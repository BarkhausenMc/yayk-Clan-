const Database = require('better-sqlite3');

const db = new Database('clan.sqlite');

db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS clan_config (
    guild_id TEXT PRIMARY KEY,
    current_clan TEXT,
    join_price INTEGER NOT NULL DEFAULT 0,
    applications_enabled INTEGER NOT NULL DEFAULT 0,
    applications_until INTEGER,
    panel_channel_id TEXT,
    panel_message_id TEXT
  )
`);

const columns = db.prepare('PRAGMA table_info(clan_config)').all().map(column => column.name);

const migrations = {
  panel_channel_id: 'ALTER TABLE clan_config ADD COLUMN panel_channel_id TEXT',
  panel_message_id: 'ALTER TABLE clan_config ADD COLUMN panel_message_id TEXT',
  applications_until: 'ALTER TABLE clan_config ADD COLUMN applications_until INTEGER'
};

for (const [column, statement] of Object.entries(migrations)) {
  if (!columns.includes(column)) {
    db.exec(statement);
  }
}

function getConfig(guildId) {
  let config = db.prepare('SELECT * FROM clan_config WHERE guild_id = ?').get(guildId);

  if (!config) {
    db.prepare('INSERT INTO clan_config (guild_id) VALUES (?)').run(guildId);
    config = db.prepare('SELECT * FROM clan_config WHERE guild_id = ?').get(guildId);
  }

  return config;
}

function getEnabledConfigs() {
  return db.prepare('SELECT * FROM clan_config WHERE applications_enabled = 1').all();
}

function setCurrentClan(guildId, clan) {
  getConfig(guildId);
  db.prepare('UPDATE clan_config SET current_clan = ? WHERE guild_id = ?').run(clan, guildId);
}

function setJoinPrice(guildId, price) {
  getConfig(guildId);
  db.prepare('UPDATE clan_config SET join_price = ? WHERE guild_id = ?').run(price, guildId);
}

function setApplicationsEnabled(guildId, enabled) {
  getConfig(guildId);
  db.prepare('UPDATE clan_config SET applications_enabled = ? WHERE guild_id = ?').run(enabled ? 1 : 0, guildId);
}

function setApplicationsUntil(guildId, timestamp) {
  getConfig(guildId);
  db.prepare('UPDATE clan_config SET applications_until = ? WHERE guild_id = ?').run(timestamp, guildId);
}

function setPanelMessage(guildId, channelId, messageId) {
  getConfig(guildId);
  db.prepare('UPDATE clan_config SET panel_channel_id = ?, panel_message_id = ? WHERE guild_id = ?')
    .run(channelId, messageId, guildId);
}

function clearPanelMessage(guildId) {
  db.prepare('UPDATE clan_config SET panel_channel_id = NULL, panel_message_id = NULL WHERE guild_id = ?')
    .run(guildId);
}

module.exports = {
  getConfig,
  getEnabledConfigs,
  setCurrentClan,
  setJoinPrice,
  setApplicationsEnabled,
  setApplicationsUntil,
  setPanelMessage,
  clearPanelMessage
};
