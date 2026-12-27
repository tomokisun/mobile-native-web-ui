import { native } from '@mnwui/bridge';
import type { CalendarEvent, ContactField, PickedContact } from './organizer.contract.ts';

export type * from './organizer.contract.ts';

/** Lets the user choose one phone number or email address. Resolves with undefined when cancelled. */
export const pickContact = async (field: ContactField): Promise<PickedContact | undefined> =>
  (await native.contacts.pick({ field })).contact ?? undefined;

export interface NewEvent extends Omit<CalendarEvent, 'start' | 'end'> {
  start: Date;
  /** An hour after `start` when left out. */
  end?: Date;
}

/** Opens the calendar's editor. Resolves with undefined on Android, which does not tell whether the event was saved. */
export const addCalendarEvent = async ({ start, end, ...event }: NewEvent): Promise<boolean | undefined> =>
  (await native.calendar.addEvent({ ...event, start: start.getTime(), end: end?.getTime() })).saved ?? undefined;
