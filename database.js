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
    clan TEXT NOT NULL DEFAULT 'yayk5',
    preis TEXT NOT NULL DEFAULT '500m',
    applications_until INTEGER,
    applications_enabled INTEGER NOT NULL DEFAULT 1,
    panel_channel_id TEXT,
    panel_message_id TEXT
);

INSERT OR IGNORE INTO clan_config (id)
VALUES (1);
`);

// ==========================================
// CLAN BLACKLIST
// ==========================================

db.exec(`
CREATE TABLE IF NOT EXISTS clan_blacklist (
    discord_id TEXT PRIMARY KEY,
    reason TEXT,
    created_at INTEGER NOT NULL
);
`);

db.exec(`
CREATE TABLE IF NOT EXISTS verify_list_panel (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    channel_id TEXT,
    message_id TEXT
);
INSERT OR IGNORE INTO verify_list_panel (id) VALUES (1);
`);

const clanColumns = db.prepare(`PRAGMA table_info(clan_config)`).all().map(c => c.name);

if (!clanColumns.includes('applications_until')) {
    db.exec(`ALTER TABLE clan_config ADD COLUMN applications_until INTEGER`);
}

if (clanColumns.includes('bewerbungsphase')) {
    const legacy = db.prepare(`SELECT id, bewerbungsphase FROM clan_config WHERE bewerbungsphase IS NOT NULL`).all();
    const setUntil = db.prepare(`UPDATE clan_config SET applications_until = ? WHERE id = ?`);

    for (const row of legacy) {
        const raw = String(row.bewerbungsphase).trim();
        let ts = Date.parse(raw);

        if (Number.isNaN(ts)) {
            const de = raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
            if (de) {
                const hour = de[4] !== undefined ? Number(de[4]) : 23;
                const minute = de[5] !== undefined ? Number(de[5]) : 59;
                ts = new Date(Number(de[3]), Number(de[2]) - 1, Number(de[1]), hour, minute).getTime();
            }
        }

        if (!Number.isNaN(ts)) setUntil.run(ts, row.id);
    }
}

const getVerifyListPanelStmt = db.prepare(`SELECT channel_id, message_id FROM verify_list_panel WHERE id = 1`);
const setVerifyListPanelStmt = db.prepare(`UPDATE verify_list_panel SET channel_id = ?, message_id = ? WHERE id = 1`);

function getVerifyListPanel() {
    return getVerifyListPanelStmt.get();
}

function setVerifyListPanel(channelId, messageId) {
    setVerifyListPanelStmt.run(channelId, messageId);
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
// CLAN CONFIG BLACKLIST
// ==========================================
const insertBlacklistStmt = db.prepare(`
    INSERT INTO clan_blacklist (discord_id, reason, created_at)
    VALUES (?, ?, ?)
    ON CONFLICT(discord_id) DO UPDATE SET reason = excluded.reason
`);

const deleteBlacklistStmt = db.prepare(`
    DELETE FROM clan_blacklist WHERE discord_id = ?
`);

const getBlacklistStmt = db.prepare(`
    SELECT * FROM clan_blacklist WHERE discord_id = ?
`);

const getBlacklistAllStmt = db.prepare(`
    SELECT * FROM clan_blacklist ORDER BY created_at DESC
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

function addToBlacklist(discordId, reason) {
    insertBlacklistStmt.run(discordId, reason || null, Date.now());
}

function removeFromBlacklist(discordId) {
    return deleteBlacklistStmt.run(discordId).changes > 0;
}

function getBlacklistEntry(discordId) {
    return getBlacklistStmt.get(discordId);
}

function getBlacklist() {
    return getBlacklistAllStmt.all();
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
    clearPanelMessage,
    addToBlacklist,
    removeFromBlacklist,
    getBlacklistEntry,
    getBlacklist,
    getVerifyListPanel,
    setVerifyListPanel
};
