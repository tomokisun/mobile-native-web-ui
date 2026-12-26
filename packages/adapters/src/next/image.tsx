import type { CSSProperties, ImgHTMLAttributes, Ref } from 'react';

type StaticImage = { src: string; width?: number; height?: number };
export interface ImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> {
  src: string | StaticImage | { default: StaticImage };
  alt: string;
  width?: number | `${number}`;
  height?: number | `${number}`;
  fill?: boolean;
  loader?: (args: { src: string; width: number; quality?: number }) => string;
  quality?: number | `${number}`;
  priority?: boolean;
  preload?: boolean;
  placeholder?: string;
  blurDataURL?: string;
  unoptimized?: boolean;
  onLoadingComplete?: unknown;
  overrideSrc?: string;
  ref?: Ref<HTMLImageElement>;
}

const FILL: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

/** A plain `<img>`. The optimizing server of Next.js is not there, so images come in their own size. */
export default function Image({
  src, fill, loader, quality, priority, preload, style, width, height, loading,
  placeholder: _p, blurDataURL: _b, unoptimized: _u, onLoadingComplete: _o, overrideSrc: _s, ...rest
}: ImageProps) {
  const image: StaticImage = typeof src === 'string' ? { src } : 'default' in src ? src.default : src;
  const w = width ?? image.width;
  return (
    <img
      {...rest}
      src={loader ? loader({ src: image.src, width: Number(w ?? 1080), quality: quality === undefined ? undefined : Number(quality) }) : image.src}
      width={fill ? undefined : w}
      height={fill ? undefined : height ?? image.height}
      loading={priority || preload ? 'eager' : loading ?? 'lazy'}
      decoding="async"
      style={fill ? { ...FILL, ...style } : style}
    />
  );
}
