// Adds up OTLP requests from many devices. Everything the dashboard shows comes from here.

const attributes = (list = []) => Object.fromEntries(list.map(({ key, value }) => [key, value.stringValue]));

/** The value below which `share` of a histogram lies, read off its buckets. */
export function percentile({ buckets, bounds, max }, share) {
  const total = buckets.reduce((a, b) => a + b, 0);
  let left = total * share;
  for (const [index, count] of buckets.entries()) {
    if (count > 0 && left <= count) {
      const from = bounds[index - 1] ?? 0;
      return Math.min(max, from + ((Math.min(bounds[index] ?? max, max) - from) * left) / count);
    }
    left -= count;
  }
  return undefined;
}

export class Store {
  /** `{ name, attributes, resource, value }` for counters, `{ ..., buckets, bounds, max, value }` for histograms. */
  #points = new Map();
  #errors = new Map();

  metrics(request) {
    for (const { resource, scopeMetrics } of request.resourceMetrics) {
      const device = attributes(resource.attributes);
      for (const { name, sum, histogram } of scopeMetrics.flatMap(({ metrics }) => metrics)) {
        for (const point of (sum ?? histogram).dataPoints) this.#add(name, attributes(point.attributes), device, point);
      }
    }
  }

  logs(request) {
    for (const { resource, scopeLogs } of request.resourceLogs) {
      const device = attributes(resource.attributes);
      for (const record of scopeLogs.flatMap(({ logRecords }) => logRecords)) {
        const values = attributes(record.attributes);
        const error = { type: values['exception.type'], message: values['exception.message'], stack: values['exception.stacktrace'], route: values.route, os: device['os.name'], version: device['mnwui.bundle.version'] };
        const key = JSON.stringify(error);
        const seen = this.#errors.get(key) ?? { ...error, count: 0 };
        seen.count += Number(values.count);
        this.#errors.set(key, seen);
      }
    }
  }

  #add(name, own, device, point) {
    const resource = { os: device['os.name'], version: device['mnwui.bundle.version'] };
    const key = JSON.stringify([name, own, resource]);
    const known = this.#points.get(key) ?? { name, attributes: own, resource, value: 0, buckets: point.bucketCounts?.map(() => 0), bounds: point.explicitBounds, max: 0 };
    known.value += Number(point.asInt ?? point.count);
    known.buckets = known.buckets?.map((count, index) => count + Number(point.bucketCounts[index]));
    known.max = Math.max(known.max, point.max ?? 0);
    this.#points.set(key, known);
  }

  /** `filter` narrows by the resource: `{ os: 'iOS' }`. */
  summary(filter = {}) {
    const points = [...this.#points.values()].filter(({ resource }) => Object.entries(filter).every(([key, value]) => resource[key] === value));
    const of = (name, match = {}) => points.filter((p) => p.name === name && Object.entries(match).every(([key, value]) => p.attributes[key] === value));
    const count = (list) => list.reduce((sum, { value }) => sum + value, 0);
    const merge = (list) => list.length > 0 && {
      buckets: list[0].buckets.map((_, index) => list.reduce((sum, { buckets }) => sum + buckets[index], 0)),
      bounds: list[0].bounds,
      max: Math.max(...list.map(({ max }) => max)),
    };
    const speed = (list) => {
      const all = merge(list);
      return all ? { count: count(list), p50: percentile(all, 0.5), p95: percentile(all, 0.95) } : { count: 0 };
    };
    const share = (list, name, value) => (list.length ? count(list.filter((p) => p.attributes[name] === value)) / count(list) : undefined);
    const group = (list, key) => [...Map.groupBy(list, key)].filter(([name]) => name !== undefined);

    const pushes = of('mnwui.push.duration', { start: 'tap' });
    const checks = of('mnwui.update.check');
    return {
      systems: [...new Set([...this.#points.values()].map(({ resource }) => resource.os))].sort(),
      launch: speed(of('mnwui.launch.duration', { ok: 'true' })),
      push: { ...speed(pushes), histogram: merge(pushes) },
      spareHitRate: share(of('mnwui.push.duration'), 'spare_hit', 'true'),
      errors: count(of('mnwui.runtime.error')),
      // Users saw these. The others were off screen when their process ended.
      interruptions: count(of('mnwui.screen.recovered', { visible: 'true' })),
      failedScreens: count(of('mnwui.screen.failed')),
      updates: {
        checks: count(checks),
        failureRate: share(checks, 'result', 'error'),
        reverted: count(of('mnwui.update.reverted')),
        failures: group(checks.filter(({ attributes: a }) => a.result === 'error'), (p) => p.attributes.reason).map(([reason, list]) => ({ reason, count: count(list) })),
      },
      routes: group([...of('mnwui.push.duration'), ...of('mnwui.runtime.error'), ...of('mnwui.screen.failed')], (p) => p.attributes.route).map(([route, list]) => {
        const opened = list.filter(({ name }) => name === 'mnwui.push.duration');
        return {
          route, ...speed(opened),
          timeoutRate: share(opened, 'via', 'timeout'),
          errors: count(list.filter(({ name }) => name === 'mnwui.runtime.error')),
          failed: count(list.filter(({ name }) => name === 'mnwui.screen.failed')),
        };
      }).sort((a, b) => b.count - a.count),
      versions: group(points, (p) => p.resource.version).map(([version, list]) => {
        const named = (name) => list.filter((p) => p.name === name);
        const launches = count(named('mnwui.launch.duration'));
        return { version, launches, push: speed(named('mnwui.push.duration').filter((p) => p.attributes.start === 'tap')), errorsPerLaunch: launches ? count(named('mnwui.runtime.error')) / launches : undefined };
      }).sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true })),
      stacks: [...this.#errors.values()].filter(({ os }) => !filter.os || os === filter.os).sort((a, b) => b.count - a.count).slice(0, 50),
    };
  }
}
