const Database = require('better-sqlite3');

const db = new Database('./verify.db');

db.pragma('journal_mode = WAL');

// ==========================================
// MINECRAFT VERIFICATION
// ==========================================

db.exec(`
CREATE TABLE IF NOT EXISTS verify_codes (
    code TEXT PRIMARY KEY,
    discord_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS verifications (
    discord_id TEXT PRIMARY KEY,
    mc_name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    verified_at INTEGER NOT NULL
);
`);

// ==========================================
// CLAN CONFIGURATION
// ==========================================

db.exec(`
CREATE TABLE IF NOT EXISTS clan_config (
    id INTEGER PRIMARY KEY,
    clan TEXT NOT NULL DEFAULT 'yayk main',
    preis TEXT NOT NULL DEFAULT '10€',
    applications_until INTEGER,
    applications_enabled INTEGER NOT NULL DEFAULT 1,
    panel_channel_id TEXT,
    panel_message_id TEXT
);

INSERT OR IGNORE INTO clan_config (id)
VALUES (1);
`);

const BERLIN_TZ = 'Europe/Berlin';

function getTimeZoneOffsetMs(utcMs) {
    const dtf = new Intl.DateTimeFormat('en-US', {
        timeZone: BERLIN_TZ,
        hour12: false,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });

    const parts = {};
    for (const part of dtf.formatToParts(new Date(utcMs))) {
        if (part.type !== 'literal') parts[part.type] = part.value;
    }

    const asUtc = Date.UTC(
        Number(parts.year),
        Number(parts.month) - 1,
        Number(parts.day),
        Number(parts.hour) % 24,
        Number(parts.minute),
        Number(parts.second)
    );

    return asUtc - utcMs;
}

function berlinToUtcMs(year, month, day, hour, minute) {
    const guess = Date.UTC(year, month - 1, day, hour, minute);
    const offset1 = getTimeZoneOffsetMs(guess);
    let ts = guess - offset1;
    const offset2 = getTimeZoneOffsetMs(ts);
    if (offset2 !== offset1) ts = guess - offset2;
    return ts;
}

function parseLegacyDate(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return null;

    const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if (iso) {
        return berlinToUtcMs(Number(iso[1]), Number(iso[2]), Number(iso[3]), Number(iso[4]), Number(iso[5]));
    }

    const de = raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
    if (de) {
        const hour = de[4] !== undefined ? Number(de[4]) : 23;
        const minute = de[5] !== undefined ? Number(de[5]) : 59;
        if (hour > 23 || minute > 59) return null;
        return berlinToUtcMs(Number(de[3]), Number(de[2]), Number(de[1]), hour, minute);
    }

    return null;
}

const clanColumns = db.prepare(`PRAGMA table_info(clan_config)`).all().map(column => column.name);

if (!clanColumns.includes('applications_until')) {
    db.exec(`ALTER TABLE clan_config ADD COLUMN applications_until INTEGER`);
}

if (clanColumns.includes('bewerbungsphase')) {
    const legacyRows = db.prepare(`
        SELECT id, bewerbungsphase FROM clan_config
        WHERE applications_until IS NULL AND bewerbungsphase IS NOT NULL
    `).all();

    const setLegacyStmt = db.prepare(`
        UPDATE clan_config SET applications_until = ? WHERE id = ?
    `);

    for (const row of legacyRows) {
        const timestamp = parseLegacyDate(row.bewerbungsphase);
        if (timestamp !== null) setLegacyStmt.run(timestamp, row.id);
    }
}

// ==========================================
// VERIFICATION STATEMENTS
// ==========================================

const insertCodeStmt = db.prepare(`
    INSERT INTO verify_codes
    (code, discord_id, created_at, expires_at)
    VALUES (?, ?, ?, ?)
`);

const getCodeStmt = db.prepare(`
    SELECT * FROM verify_codes WHERE code = ?
`);

const deleteCodeStmt = db.prepare(`
    DELETE FROM verify_codes WHERE code = ?
`);

const deleteCodesForDiscordStmt = db.prepare(`
    DELETE FROM verify_codes WHERE discord_id = ?
`);

const deleteExpiredCodesStmt = db.prepare(`
    DELETE FROM verify_codes WHERE expires_at < ?
`);

const insertVerificationStmt = db.prepare(`
    INSERT INTO verifications (discord_id, mc_name, verified_at)
    VALUES (?, ?, ?)
`);

const getVerificationByDiscordStmt = db.prepare(`
    SELECT * FROM verifications WHERE discord_id = ?
`);

const getVerificationByMcStmt = db.prepare(`
    SELECT * FROM verifications WHERE mc_name = ?
`);

const deleteVerificationByDiscordStmt = db.prepare(`
    DELETE FROM verifications WHERE discord_id = ?
`);

// ==========================================
// CLAN CONFIG STATEMENTS
// ==========================================

const getConfigStmt = db.prepare(`
    SELECT * FROM clan_config WHERE id = 1
`);

const updateConfigStmt = db.prepare(`
    UPDATE clan_config
    SET clan = ?,
        preis = ?,
        applications_until = ?,
        applications_enabled = ?
    WHERE id = 1
`);

const setPanelMessageStmt = db.prepare(`
    UPDATE clan_config
    SET panel_channel_id = ?,
        panel_message_id = ?
    WHERE id = 1
`);

const clearPanelMessageStmt = db.prepare(`
    UPDATE clan_config
    SET panel_channel_id = NULL,
        panel_message_id = NULL
    WHERE id = 1
`);

// ==========================================
// CLAN CONFIG FUNCTIONS
// ==========================================

function getConfig() {
    return getConfigStmt.get();
}

function getEnabledConfigs() {
    return db.prepare(`
        SELECT * FROM clan_config
        WHERE applications_enabled = 1
    `).all();
}

function updateClanConfig(data) {
    const current = getConfig();

    updateConfigStmt.run(
        data.clan ?? current.clan,
        data.preis ?? current.preis,
        data.applications_until !== undefined ? data.applications_until : current.applications_until,
        data.applications_enabled ?? current.applications_enabled
    );
}

function setCurrentClan(clan) {
    updateClanConfig({ clan });
}

function setJoinPrice(preis) {
    updateClanConfig({ preis });
}

function setApplicationsEnabled(enabled) {
    updateClanConfig({
        applications_enabled: enabled ? 1 : 0
    });
}

function setApplicationsUntil(durationMs) {
    updateClanConfig({ applications_until: Date.now() + durationMs });
}

function setPanelMessage(channelId, messageId) {
    setPanelMessageStmt.run(channelId, messageId);
}

function clearPanelMessage() {
    clearPanelMessageStmt.run();
}

// ==========================================
// EXPORTS
// ==========================================

module.exports = {
    db,

    // Verification
    insertCodeStmt,
    getCodeStmt,
    deleteCodeStmt,
    deleteCodesForDiscordStmt,
    deleteExpiredCodesStmt,
    insertVerificationStmt,
    getVerificationByDiscordStmt,
    getVerificationByMcStmt,
    deleteVerificationByDiscordStmt,

    // Clan
    getConfig,
    getEnabledConfigs,
    updateClanConfig,
    setCurrentClan,
    setJoinPrice,
    setApplicationsEnabled,
    setApplicationsUntil,
    setPanelMessage,
    clearPanelMessage
};
