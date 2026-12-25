export const newId = () => crypto.randomUUID();

/** Same recurring payment and date, same ID: it can be booked twice without doubling. */
export const recurringBookingId = (recurringId: string, date: string) => `${recurringId}:${date}`;

const random = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
/** Part of a webhook address. */
export const newConnectionId = () => random(8);
export const newSecret = () => random(24);
