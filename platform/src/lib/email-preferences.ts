/** A person's choices about optional email (Settings, Notifications). */
export interface EmailPreferences { activity: boolean; messages: boolean; programmes: boolean; frequency: 'daily' | 'weekly' }
