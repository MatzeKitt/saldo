import { and, eq } from 'drizzle-orm';
import { nextOccurrence, occurrences, wallClock } from '../domain/dates.ts';
import { recurringBookingId } from '../domain/ids.ts';
import type { Db } from './db/open.ts';
import { booking, recurring, user } from './db/schema.ts';

/** Books recurring payments whose day has come, also those from while the server was off. */
export function runSchedule(db: Db, at = new Date()) {
	for (const who of db.select().from(user).all()) {
		const today = wallClock(at, who.timeZone).date;
		for (const r of db.select().from(recurring).where(eq(recurring.userId, who.id)).all()) {
			if (r.next > today) continue;
			db.transaction((tx) => {
				for (const date of occurrences(r.anchor, r.interval, r.next, today)) {
					tx.insert(booking)
						.values({ userId: who.id, id: recurringBookingId(r.id, date), date, title: r.title, amount: r.amount, share: r.share, categoryId: r.categoryId, note: r.note, occasion: '', guests: '', recurringId: r.id, source: '', createdAt: at.getTime() })
						// Never replaced: it may have been edited or deleted already
						.onConflictDoNothing()
						.run();
				}
				tx.update(recurring).set({ next: nextOccurrence(r.anchor, r.interval, today) }).where(and(eq(recurring.userId, who.id), eq(recurring.id, r.id))).run();
			});
		}
	}
}

export function startScheduler(db: Db) {
	const tick = () => {
		try {
			runSchedule(db);
		} catch (error) {
			console.error('Scheduler failed', error);
		}
	};
	tick();
	const timer = setInterval(tick, 30_000);
	timer.unref();
	return () => clearInterval(timer);
}
