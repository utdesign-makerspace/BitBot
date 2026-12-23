import { type calendar_v3, google } from 'googleapis';
import { addWeeks, parseISO } from 'date-fns';
import * as Discord from 'discord.js';

export interface Event {
	start: string;
	end: string;
	id: string;
	status: string;
	summary: string;
	description: string;
}

export async function getGoogleEvents(): Promise<Event[]> {
	const client = new google.auth.GoogleAuth({
		keyFile: './google-credentials.json',
		scopes: ['https://www.googleapis.com/auth/calendar']
	});

	const calendar = google.calendar({ version: 'v3', auth: client });

	const data = await calendar.events.list({
		// Read at call time so dotenv has already loaded.
		calendarId: process.env.CALENDAR_ID,
		timeMin: new Date().toISOString(),
		timeMax: addWeeks(new Date(), 2).toISOString(),
		singleEvents: true,
		orderBy: 'startTime'
	});

	const items = data.data.items ?? [];

	return items.flatMap((appointment: calendar_v3.Schema$Event): Event[] => {
		// Timed events use dateTime; all-day events use a bare date.
		const start = appointment.start?.dateTime || appointment.start?.date;
		const end = appointment.end?.dateTime || appointment.end?.date;
		if (!start || !end) return [];

		return [
			{
				start,
				end,
				id: appointment.id ?? '',
				status: appointment.status ?? '',
				summary: appointment.summary || 'Untitled event',
				description: appointment.description
					? appointment.description.replace(/<[^>]*>?/gm, '')
					: ''
			}
		];
	});
}

export async function updateDiscordEvents(guild: Discord.Guild): Promise<void> {
	const now = Date.now();
	const events = await getGoogleEvents();
	// fetch() instead of .cache so we never miss events after a restart.
	const existing = await guild.scheduledEvents.fetch();

	for (const e of events) {
		if (e.status === 'cancelled') continue;

		// parseISO treats date-only strings (all-day events) as local midnight.
		const startDate = parseISO(e.start);
		// Discord limits: name 100 chars, description 1000 chars.
		const name = e.summary.slice(0, 100);

		const alreadyExists = existing.some(
			(event) =>
				event.name === name &&
				event.scheduledStartAt?.getTime() === startDate.getTime()
		);

		if (startDate.getTime() <= now || alreadyExists) continue;

		try {
			await guild.scheduledEvents.create({
				name,
				scheduledStartTime: startDate,
				scheduledEndTime: parseISO(e.end),
				privacyLevel: Discord.GuildScheduledEventPrivacyLevel.GuildOnly,
				entityType: Discord.GuildScheduledEventEntityType.External,
				description: e.description.slice(0, 1000),
				entityMetadata: {
					location: 'UTDesign Makerspace (SPN 2.220)'
				}
			});
			console.log(
				`📆 ${name} event at ${startDate.toLocaleString()} created on Discord`
			);
		} catch (err) {
			// One bad event shouldn't stop the rest from syncing.
			console.error(`Failed to create Discord event "${name}":`, err);
		}
	}
}

export async function deleteDiscordEvents(guild: Discord.Guild): Promise<void> {
	const events = await guild.scheduledEvents.fetch();
	for (const [, event] of events) {
		await event.delete();
		console.log(`🗑️ Deleted ${event.name} event on Discord`);
	}
	console.log('✅ All events deleted');
	return;
}