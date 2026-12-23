require('dotenv').config();

const crypto = require('crypto');
const mineflayer = require('mineflayer');

const {
  Client,
  GatewayIntentBits,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags,
  ActionRowBuilder,
  ButtonBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ButtonStyle,
  Events,
  ChannelType,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  LabelBuilder
} = require('discord.js');

const {
    // Minecraft Verification
    insertCodeStmt,
    getCodeStmt,
    deleteCodeStmt,
    deleteCodesForDiscordStmt,
    deleteExpiredCodesStmt,
    insertVerificationStmt,
    getVerificationByDiscordStmt,
    getVerificationByMcStmt,
    deleteVerificationByDiscordStmt,

    // Clan Configuration
    getConfig,
    getEnabledConfigs,
    setCurrentClan,
    setJoinPrice,
    setApplicationsEnabled,
    setApplicationsUntil,
    setPanelMessage,
    clearPanelMessage
} = require('./database');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

const CLANS = ['yayk main', 'yayk0', 'yayk1', 'yayk2', 'yayk3', 'yayk4', 'yayk5', 'TRADE'];

const CLAN_LEADER_ROLES = {
  'yayk main leader': process.env.LEADER_ROLE_YAYK_MAIN,
  'yayk0 leader': process.env.LEADER_ROLE_YAYK0,
  'yayk1 leader': process.env.LEADER_ROLE_YAYK1,
  'yayk2 leader': process.env.LEADER_ROLE_YAYK2,
  'yayk3 leader': process.env.LEADER_ROLE_YAYK3,
  'yayk4 leader': process.env.LEADER_ROLE_YAYK4,
  'yayk5 leader': process.env.LEADER_ROLE_YAYK5,
  'TRADE leader': process.env.LEADER_ROLE_TRADE
};

const CLAN_MEMBER_ROLES = {
  'yayk main': process.env.CLAN_ROLE_YAYK_MAIN,
  'yayk0': process.env.CLAN_ROLE_YAYK0,
  'yayk1': process.env.CLAN_ROLE_YAYK1,
  'yayk2': process.env.CLAN_ROLE_YAYK2,
  'yayk3': process.env.CLAN_ROLE_YAYK3,
  'yayk4': process.env.CLAN_ROLE_YAYK4,
  'yayk5': process.env.CLAN_ROLE_YAYK5,
  'trader': process.env.CLAN_ROLE_TRADE
};

const AUTHORIZED_USER_IDS = [
  '1300411222126100542'
];

const VERIFY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VERIFY_CODE_LENGTH = 6;
const VERIFY_CODE_TTL_MS = 10 * 60 * 1000;

function infoContainer(text) {
  return new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(text)
    );
}

const V2_EPHEMERAL = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral;

// ==========================================
// BEWERBUNGSPHASE (Europe/Berlin)
// ==========================================

const BERLIN_TZ = 'Europe/Berlin';

function getTimeZoneOffsetMs(utcMs, timeZone) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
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
  const offset1 = getTimeZoneOffsetMs(guess, BERLIN_TZ);
  let ts = guess - offset1;
  const offset2 = getTimeZoneOffsetMs(ts, BERLIN_TZ);
  if (offset2 !== offset1) ts = guess - offset2;
  return ts;
}

function parseBewerbungsphase(value) {
  if (value === null || value === undefined) return null;

  const raw = String(value).trim();
  if (!raw) return null;

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? null : parsed;
  }

  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (iso) {
    return berlinToUtcMs(Number(iso[1]), Number(iso[2]), Number(iso[3]), Number(iso[4]), Number(iso[5]));
  }

  const isoDate = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDate) {
    return berlinToUtcMs(Number(isoDate[1]), Number(isoDate[2]), Number(isoDate[3]), 23, 59);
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

function toBerlinIsoString(utcMs) {
  const dtf = new Intl.DateTimeFormat('en-CA', {
    timeZone: BERLIN_TZ,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });

  const parts = {};
  for (const part of dtf.formatToParts(new Date(utcMs))) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }

  const hour = parts.hour === '24' ? '00' : parts.hour;

  return `${parts.year}-${parts.month}-${parts.day}T${hour}:${parts.minute}`;
}

function formatBerlinDate(utcMs) {
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: BERLIN_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(utcMs));
}

function describeBewerbungsphase(value) {
  const ts = parseBewerbungsphase(value);
  return ts !== null ? `${formatBerlinDate(ts)} Uhr` : value;
}

function getBewerbungsStatus(config) {
  const deadline = parseBewerbungsphase(config.bewerbungsphase);
  const expired = deadline !== null && Date.now() >= deadline;
  const open = Boolean(config.applications_enabled) && !expired;

  return { open, expired, deadline };
}

async function checkBewerbungsphase() {
  const config = getConfig();
  if (!config.applications_enabled) return;

  const deadline = parseBewerbungsphase(config.bewerbungsphase);
  if (deadline === null || Date.now() < deadline) return;

  setApplicationsEnabled(false);
  await updateClanBewerbungsPanel();
  console.log('[CLAN PANEL] Bewerbungsphase abgelaufen – Bewerbungen automatisch geschlossen.');
}

setInterval(() => {
  checkBewerbungsphase().catch((error) => console.error('[CLAN PANEL]', error));
}, 30 * 1000);

client.once(Events.ClientReady, () => {
  checkBewerbungsphase().catch((error) => console.error('[CLAN PANEL]', error));
});

function generateVerifyCode() {
  let code = '';
  for (let i = 0; i < VERIFY_CODE_LENGTH; i++) {
    code += VERIFY_ALPHABET[crypto.randomInt(VERIFY_ALPHABET.length)];
  }
  return code;
}

async function handleVerify(interaction) {
  const existing = getVerificationByDiscordStmt.get(interaction.user.id);
  if (existing) {
    await interaction.reply({
      flags: V2_EPHEMERAL,
      components: [infoContainer(
        `### Bereits verifiziert\nDein Discord-Account ist bereits mit dem Minecraft-Account **${existing.mc_name}** verknüpft.\n-# Mit \`/unverify\` kannst du die Verknüpfung trennen.`
      )]
    });
    return;
  }

  if (!mcBot || !mcBot.entity) {
    await interaction.reply({
      flags: V2_EPHEMERAL,
      components: [infoContainer(
        '### Minecraft-Bot offline\nDer Minecraft-Bot ist aktuell nicht online. Versuche es bitte später erneut.'
      )]
    });
    return;
  }

  const now = Date.now();
  deleteExpiredCodesStmt.run(now);
  deleteCodesForDiscordStmt.run(interaction.user.id);

  const code = generateVerifyCode();
  insertCodeStmt.run(code, interaction.user.id, now, now + VERIFY_CODE_TTL_MS);

  await interaction.reply({
    flags: V2_EPHEMERAL,
    components: [
      new ContainerBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent('### Minecraft Verify\nSchreibe dem Minecraft-Bot im Spiel folgendes:'),
          new TextDisplayBuilder().setContent(`\`\`\`\n/msg ${mcBot.username} ${code}\n\`\`\``),
          new TextDisplayBuilder().setContent(`Der Code \`${code}\` ist **10 Minuten** gültig.`)
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent('-# Nach dem Senden wirst du automatisch verknüpft und dein Nickname wird angepasst.')
        )
    ]
  });
}

async function handleUnverify(interaction) {
  const existing = getVerificationByDiscordStmt.get(interaction.user.id);
  if (!existing) {
    await interaction.reply({
      flags: V2_EPHEMERAL,
      components: [infoContainer(
        '### Nicht verifiziert\nDu bist aktuell mit keinem Minecraft-Account verknüpft.'
      )]
    });
    return;
  }

  deleteVerificationByDiscordStmt.run(existing.discord_id);
  deleteCodesForDiscordStmt.run(interaction.user.id);

  let nickReset = false;
  try {
    const guild = client.guilds.cache.get(process.env.GUILD_ID)
      || await client.guilds.fetch(process.env.GUILD_ID);
    const member = await guild.members.fetch(interaction.user.id);
    await member.setNickname(member.user.username, 'Minecraft unverify');
    nickReset = true;

    const dmContainer = new ContainerBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent('### 🔗 Verknüpfung getrennt'),
        new TextDisplayBuilder().setContent(`Die Verbindung zwischen deinem Discord-Account und dem Minecraft-Account **${existing.mc_name}** wurde gelöscht.`)
      );

    member.send({ flags: MessageFlags.IsComponentsV2, components: [dmContainer] }).catch(() => {});
  } catch (error) {
    console.error('Nickname konnte nicht zurückgesetzt werden:', error.message);
  }

  await interaction.reply({
    flags: V2_EPHEMERAL,
    components: [infoContainer(
      `### Verknüpfung getrennt\nDie Verbindung zwischen deinem Discord-Account und **${existing.mc_name}** wurde gelöscht.${nickReset ? '' : '\n-# Dein Nickname konnte nicht zurückgesetzt werden (fehlende Rechte oder Server-Owner).'}`
    )]
  });
}

function createClanBewerbungsContainer() {
    const config = getConfig();
    const { open, deadline } = getBewerbungsStatus(config);
    const deadlineText = deadline !== null
        ? `${formatBerlinDate(deadline)} Uhr`
        : config.bewerbungsphase;

    return new ContainerBuilder()
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '# yayk Clan Bewerbung'
            )
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `**Clan:** ${config.clan}\n` +
                `**Preis:** ${config.preis}\n` +
                `**Bewerbungsphase schließt in:** ${deadlineText}\n\n` +
                `**Bewerbungsstatus:** ${open ? '🟢 Geöffnet' : '🔴 Geschlossen'}`
            )
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addActionRowComponents(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('clan_bewerbung_start')
                    .setLabel('Jetzt bewerben')
                    .setStyle(ButtonStyle.Success)
                    .setDisabled(!open)
            )
        );
}

async function updateClanBewerbungsPanel() {
    const config = getConfig();

    if (!config.panel_channel_id || !config.panel_message_id) {
        return false;
    }

    try {
        const channel = await client.channels.fetch(
            config.panel_channel_id
        );

        if (!channel || !channel.isTextBased()) {
            return false;
        }

        const message = await channel.messages.fetch(
            config.panel_message_id
        );

        await message.edit({
            flags: MessageFlags.IsComponentsV2,
            components: [createClanBewerbungsContainer()]
        });

        return true;
    } catch (error) {
        console.error('[CLAN PANEL] Aktualisierung fehlgeschlagen:', error);
        return false;
    }
}

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  try {
    if (interaction.commandName === 'verify') {
      await handleVerify(interaction);
    } else if (interaction.commandName === 'unverify') {
      await handleUnverify(interaction);
    }

    if (interaction.commandName === 'setup-clan-bewerbung-panel') {

        if (!AUTHORIZED_USER_IDS.includes(interaction.user.id)) {
            return interaction.reply({
                flags: V2_EPHEMERAL,
                components: [
                    infoContainer(
                        '### ❌ Keine Berechtigung\nDu bist nicht berechtigt, diesen Befehl auszuführen.'
                    )
                ]
            });
        }

        const message = await interaction.channel.send({
            flags: MessageFlags.IsComponentsV2,
            components: [createClanBewerbungsContainer()]
        });

        setPanelMessage(
            interaction.channelId,
            message.id
        );

        return interaction.reply({
            flags: V2_EPHEMERAL,
            components: [
                infoContainer(
                    '### ✅ Bewerbungspanel erstellt\nDas Clan-Bewerbungspanel wurde erfolgreich erstellt.'
                )
            ]
        });
    }

    if (interaction.commandName === 'clan-config') {

        if (!AUTHORIZED_USER_IDS.includes(interaction.user.id)) {
            return interaction.reply({
                flags: V2_EPHEMERAL,
                components: [
                    infoContainer(
                        '### ❌ Keine Berechtigung\nDu bist nicht berechtigt, diesen Befehl auszuführen.'
                    )
                ]
            });
        }

        const subcommand = interaction.options.getSubcommand();

        if (subcommand === 'clan') {
            setCurrentClan(interaction.options.getString('clan', true));
        } else if (subcommand === 'preis') {
            setJoinPrice(interaction.options.getString('preis', true));
        } else if (subcommand === 'bewerbungen') {
            setApplicationsEnabled(interaction.options.getBoolean('aktiv', true));
        } else if (subcommand === 'bewerbungsphase') {
            const input = interaction.options.getString('datum', true);
            const timestamp = parseBewerbungsphase(input);

            if (timestamp === null) {
                return interaction.reply({
                    flags: V2_EPHEMERAL,
                    components: [
                        infoContainer(
                            '### ❌ Ungültiges Datum\n' +
                            'Bitte nutze das Format `TT.MM.JJJJ HH:mm` in der Zeitzone Europe/Berlin.\n' +
                            'Beispiel: `31.12.2026 23:59`\n' +
                            '-# Ohne Uhrzeit wird automatisch `23:59` verwendet.'
                        )
                    ]
                });
            }

            setApplicationsUntil(toBerlinIsoString(timestamp));
            if (Date.now() >= timestamp) setApplicationsEnabled(false);
        }

        const updated = await updateClanBewerbungsPanel();

        const config = getConfig();

        return interaction.reply({
            flags: V2_EPHEMERAL,
            components: [
                infoContainer(
                    '### ✅ Clan-Konfiguration aktualisiert\n\n' +
                    `**Clan:** ${config.clan}\n` +
                    `**Preis:** ${config.preis}\n` +
                    `**Bewerbungsphase:** ${describeBewerbungsphase(config.bewerbungsphase)}\n` +
                    `**Bewerbungen:** ${config.applications_enabled ? 'Geöffnet' : 'Geschlossen'}\n\n` +
                    `**Panel:** ${updated ? 'Automatisch aktualisiert' : 'Kein gespeichertes Panel gefunden.'}`
                )
            ]
        });
    }

  } catch (error) {
    console.error(error);
    const payload = {
      flags: V2_EPHEMERAL,
      components: [infoContainer('### Fehler\nEs ist ein Fehler aufgetreten. Versuche es bitte erneut.')]
    };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(payload).catch(() => {});
    } else {
      await interaction.reply(payload).catch(() => {});
    }
  }
});

const mcBot = mineflayer.createBot({
  host: 'hugosmp.net',
  port: 25565,
  username: 'JSK1905',
  auth: 'microsoft',
  version: '1.21.4'
});

mcBot._client.on('add_resource_pack', (data) => {
  console.log(`Accept Server-Resource-Pack. url: ${data.url} , uuid: ${data.uuid}`);
  mcBot._client.write('resource_pack_receive', { uuid: data.uuid, result: 3 });
  mcBot._client.write('resource_pack_receive', { uuid: data.uuid, result: 0 });
});

mcBot.on('kicked', (reason) => {
  console.log('bot kicked!', reason);
});

mcBot.on('error', (error) => {
  console.error('[MC]', error);
});

mcBot.on('login', () => {
  console.log('[MC] eingeloggt als', mcBot.username);
});

mcBot.on('spawn', () => {
  console.log('[MC] gespawnt');
});

mcBot.on('messagestr', async (message) => {
  console.log('[MC MSG]', message);

  const match = message.match(/^\[Nachricht\]\s*(\S+)\s*->\s*Du:\s*(.+)$/);
  if (!match) return;

  const username = match[1];
  const content = match[2].trim();
  if (!username || username === mcBot.username) return;

  const codeMatch = content.toUpperCase().match(/[A-Z0-9]{6}/);
  if (!codeMatch) return;

  const code = codeMatch[0];
  const row = getCodeStmt.get(code);
  if (!row) {
    mcBot.whisper(username, 'Dieser Code ist ungültig oder abgelaufen.');
    return;
  }

  deleteCodeStmt.run(code);

  if (row.expires_at < Date.now()) {
    mcBot.whisper(username, 'Dieser Code ist abgelaufen. Erstelle auf Discord mit /verify einen neuen.');
    return;
  }

  const discordId = row.discord_id;
  const mcName = username;

  const mcTaken = getVerificationByMcStmt.get(mcName);
  if (mcTaken && mcTaken.discord_id !== discordId) {
    mcBot.whisper(username, 'Dieser Minecraft-Account ist bereits mit einem anderen Discord-Account verknüpft.');
    return;
  }

  const discordTaken = getVerificationByDiscordStmt.get(discordId);
  if (discordTaken) {
    mcBot.whisper(username, `Dein Discord-Account ist bereits mit ${discordTaken.mc_name} verknüpft.`);
    return;
  }

  insertVerificationStmt.run(discordId, mcName, Date.now());

  if (client.isReady()) {
    try {
      const guild = client.guilds.cache.get(process.env.GUILD_ID)
        || await client.guilds.fetch(process.env.GUILD_ID);

      console.log('[VERIFY] Guild gefunden:', guild?.id, guild?.name);

      const member = await guild.members.fetch(discordId);

      console.log('[VERIFY] Member gefunden:', member.user.username, '| höchste Rolle:', member.roles.highest.name, '| Bot-Rolle:', guild.members.me?.roles.highest.name, '| Owner:', member.id === guild.ownerId);

      let nickname = `${member.user.username} (${mcName})`;
      if (nickname.length > 32) nickname = nickname.slice(0, 32);

      try {
        await member.setNickname(nickname, 'Minecraft verify');
      } catch (error) {
        console.error('Nickname konnte nicht gesetzt werden:', error.message);
      }

      const dmContainer = new ContainerBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent('### ✅ Verifizierung erfolgreich'),
          new TextDisplayBuilder().setContent(`Dein Minecraft-Account **${mcName}** wurde mit deinem Discord-Account verknüpft.`)
        );

      member.send({ flags: MessageFlags.IsComponentsV2, components: [dmContainer] }).catch(() => {});
    } catch (error) {
      console.error('Member konnte nicht geladen werden:', error.message);
    }
  }

  mcBot.whisper(username, 'Erfolgreich! Dein Minecraft-Account wurde mit deinem Discord-Account verknüpft.');
});

client.login(process.env.DISCORD_BOT_TOKEN);
