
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
    bewerbungsphase TEXT NOT NULL DEFAULT '31.12.2026',
    applications_enabled INTEGER NOT NULL DEFAULT 1,
    panel_channel_id TEXT,
    panel_message_id TEXT
);

INSERT OR IGNORE INTO clan_config (id)
VALUES (1);
`);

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
        bewerbungsphase = ?,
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
        data.bewerbungsphase ?? current.bewerbungsphase,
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

function setApplicationsUntil(date) {
    updateClanConfig({ bewerbungsphase: date });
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
