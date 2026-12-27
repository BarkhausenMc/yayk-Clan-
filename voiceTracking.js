require('dotenv').config();

const path = require('path');
const Database = require('better-sqlite3');

const {
  Events,
  ContainerBuilder,
  TextDisplayBuilder,
  MessageFlags
} = require('discord.js');

const CLAN_MEMBER_ROLES = {
  'yayk main': process.env.CLAN_ROLE_YAYK_MAIN,
  yayk0: process.env.CLAN_ROLE_YAYK0,
  yayk1: process.env.CLAN_ROLE_YAYK1,
  yayk2: process.env.CLAN_ROLE_YAYK2,
  yayk3: process.env.CLAN_ROLE_YAYK3,
  yayk4: process.env.CLAN_ROLE_YAYK4,
  yayk5: process.env.CLAN_ROLE_YAYK5,
  trader: process.env.CLAN_ROLE_TRADE
};

const CLAN_LEADER_ROLES = {
  'yayk main': process.env.LEADER_ROLE_YAYK_MAIN,
  yayk0: process.env.LEADER_ROLE_YAYK0,
  yayk1: process.env.LEADER_ROLE_YAYK1,
  yayk2: process.env.LEADER_ROLE_YAYK2,
  yayk3: process.env.LEADER_ROLE_YAYK3,
  yayk4: process.env.LEADER_ROLE_YAYK4,
  yayk5: process.env.LEADER_ROLE_YAYK5,
  trader: process.env.LEADER_ROLE_TRADE
};

const CLAN_VOICE_CHANNELS = {
  'yayk main': process.env.VOICE_CHANNEL_YAYK_MAIN,
  yayk0: process.env.VOICE_CHANNEL_YAYK0,
  yayk1: process.env.VOICE_CHANNEL_YAYK1,
  yayk2: process.env.VOICE_CHANNEL_YAYK2,
  yayk3: process.env.VOICE_CHANNEL_YAYK3,
  yayk4: process.env.VOICE_CHANNEL_YAYK4,
  yayk5: process.env.VOICE_CHANNEL_YAYK5,
  trader: process.env.VOICE_CHANNEL_TRADE
};

const db = new Database(path.join(__dirname, 'voice.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS voice_stats (
    discord_id TEXT NOT NULL,
    week_start INTEGER NOT NULL,
    seconds INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (discord_id, week_start)
);

CREATE TABLE IF NOT EXISTS voice_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    min_hours REAL NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO voice_config (id, min_hours) VALUES (1, 0);
`);

const getMinStmt = db.prepare(`SELECT min_hours FROM voice_config WHERE id = 1`);
const setMinStmt = db.prepare(`UPDATE voice_config SET min_hours = ? WHERE id = 1`);
const upsertSecondsStmt = db.prepare(`
    INSERT INTO voice_stats (discord_id, week_start, seconds)
    VALUES (?, ?, ?)
    ON CONFLICT(discord_id, week_start) DO UPDATE SET seconds = seconds + excluded.seconds
`);
const getSecondsStmt = db.prepare(`SELECT seconds FROM voice_stats WHERE discord_id = ? AND week_start = ?`);

function getVoiceMinimum() {
  const row = getMinStmt.get();
  return row ? row.min_hours : 0;
}

function setVoiceMinimum(hours) {
  setMinStmt.run(hours);
}

function addVoiceSeconds(discordId, weekStart, seconds) {
  if (seconds <= 0) return;
  upsertSecondsStmt.run(discordId, weekStart, seconds);
}

function getVoiceSeconds(discordId, weekStart) {
  const row = getSecondsStmt.get(discordId, weekStart);
  return row ? row.seconds : 0;
}

const BERLIN_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin',
  hour12: false,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit'
});

function berlinParts(timestamp) {
  const parts = {};
  for (const part of BERLIN_FORMATTER.formatToParts(new Date(timestamp))) {
    parts[part.type] = part.value;
  }
  return parts;
}

function berlinOffsetMs(timestamp) {
  const p = berlinParts(timestamp);
  const asUtc = Date.UTC(
    +p.year,
    +p.month - 1,
    +p.day,
    +p.hour % 24,
    +p.minute,
    +p.second
  );
  return asUtc - Math.floor(timestamp / 1000) * 1000;
}

function berlinMidnight(year, month, day) {
  const guess = Date.UTC(year, month - 1, day);
  let timestamp = guess - berlinOffsetMs(guess);
  timestamp = guess - berlinOffsetMs(timestamp);
  return timestamp;
}

function getWeekStart(timestamp = Date.now()) {
  const p = berlinParts(timestamp);
  const weekdayIndex = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday);
  const monday = new Date(Date.UTC(+p.year, +p.month - 1, +p.day - weekdayIndex));
  return berlinMidnight(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate());
}

function getNextWeekStart(timestamp = Date.now()) {
  const p = berlinParts(timestamp);
  const weekdayIndex = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday);
  const nextMonday = new Date(Date.UTC(+p.year, +p.month - 1, +p.day + (7 - weekdayIndex)));
  return berlinMidnight(nextMonday.getUTCFullYear(), nextMonday.getUTCMonth() + 1, nextMonday.getUTCDate());
}

function formatDuration(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours === 0) return `${minutes} Min`;
  return `${hours} Std ${minutes} Min`;
}

function getClanByChannelId(channelId) {
  if (!channelId) return null;
  for (const [clan, id] of Object.entries(CLAN_VOICE_CHANNELS)) {
    if (id && id === channelId) return clan;
  }
  return null;
}

const sessions = new Map();

function updateSession(voiceState) {
  const userId = voiceState.id;
  if (userId === voiceState.client?.user?.id) return;

  const clan = getClanByChannelId(voiceState.channelId);
  const roleId = clan ? CLAN_MEMBER_ROLES[clan] : null;
  const hasRole = Boolean(roleId && voiceState.member?.roles?.cache?.has(roleId));

  if (hasRole) {
    if (!sessions.has(userId)) {
      sessions.set(userId, { guildId: voiceState.guild.id, startedAt: Date.now() });
    }
    return;
  }

  flushSession(userId);
}

function flushSession(userId) {
  const session = sessions.get(userId);
  if (!session) return;

  const now = Date.now();
  const seconds = Math.floor((now - session.startedAt) / 1000);
  if (seconds > 0) addVoiceSeconds(userId, getWeekStart(now), seconds);

  sessions.delete(userId);
}

function tick(client) {
  const now = Date.now();
  const weekStart = getWeekStart(now);

  for (const [userId, session] of sessions) {
    const guild = client.guilds.cache.get(session.guildId);
    const member = guild?.members.cache.get(userId);
    const voiceState = guild?.voiceStates.cache.get(userId);
    const clan = getClanByChannelId(voiceState?.channelId);
    const roleId = clan ? CLAN_MEMBER_ROLES[clan] : null;
    const stillValid = Boolean(roleId && member?.roles?.cache?.has(roleId));

    if (!stillValid) {
      flushSession(userId);
      continue;
    }

    const seconds = Math.floor((now - session.startedAt) / 1000);
    if (seconds > 0) {
      addVoiceSeconds(userId, weekStart, seconds);
      session.startedAt = now;
    }
  }
}

async function runWeeklyReport(client, weekStart) {
  const minHours = getVoiceMinimum();
  if (minHours <= 0) return;

  const minSeconds = Math.round(minHours * 3600);

  for (const guild of client.guilds.cache.values()) {
    let members;

    try {
      members = await guild.members.fetch();
    } catch (error) {
      console.warn('[VOICE] Member konnten nicht geladen werden:', error.message);
      continue;
    }

    for (const [clan, roleId] of Object.entries(CLAN_MEMBER_ROLES)) {
      if (!roleId) continue;

      const leaderRoleId = CLAN_LEADER_ROLES[clan];
      if (!leaderRoleId) continue;

      const leaders = members.filter((member) => member.roles.cache.has(leaderRoleId));
      if (!leaders.size) continue;

      const clanMembers = members.filter((member) => member.roles.cache.has(roleId));
      const failing = [];

      for (const member of clanMembers.values()) {
        const seconds = getVoiceSeconds(member.id, weekStart);
        if (seconds < minSeconds) {
          failing.push(`- <@${member.id}> – ${formatDuration(seconds)}`);
        }
      }

      if (!failing.length) continue;

      const label = clan === 'trader' ? 'TRADE' : clan;

      for (const leader of leaders.values()) {
        if (leader.user.bot) continue;

        const container = new ContainerBuilder().addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            '## ⚠️ Voice-Aktivität zu niedrig\n' +
            `Diese Mitglieder aus **${label}** haben das Wochenminimum von **${minHours} Std** im Clan-Voice-Channel nicht erreicht:\n\n` +
            failing.join('\n')
          )
        );

        await leader
          .send({ flags: MessageFlags.IsComponentsV2, components: [container] })
          .catch((error) => {
            console.warn(`[VOICE] DM an ${leader.user.tag} fehlgeschlagen:`, error.message);
          });
      }
    }
  }
}

function scheduleWeeklyReport(client) {
  const now = Date.now();
  const next = getNextWeekStart(now);
  const delay = Math.max(1000, Math.min(next - now, 2_000_000_000));

  setTimeout(async () => {
    try {
      await runWeeklyReport(client, getWeekStart(Date.now() - 1000));
    } catch (error) {
      console.error('[VOICE] Wochenauswertung fehlgeschlagen:', error);
    }

    scheduleWeeklyReport(client);
  }, delay);
}

function init(client) {
  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    updateSession(newState);
  });

  const start = () => {
    for (const guild of client.guilds.cache.values()) {
      for (const voiceState of guild.voiceStates.cache.values()) {
        updateSession(voiceState);
      }
    }

    scheduleWeeklyReport(client);
  };

  if (client.isReady()) {
    start();
  } else {
    client.once(Events.ClientReady, start);
  }

  setInterval(() => {
    tick(client);
  }, 60_000);
}

module.exports = {
  init,
  getVoiceMinimum,
  setVoiceMinimum,
  getVoiceSeconds,
  getWeekStart,
  formatDuration
};
