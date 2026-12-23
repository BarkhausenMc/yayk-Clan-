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

const verifyDb = new Database('verify.db');
verifyDb.pragma('journal_mode = WAL');
verifyDb.exec(`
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

const insertCodeStmt = verifyDb.prepare('INSERT INTO verify_codes (code, discord_id, created_at, expires_at) VALUES (?, ?, ?, ?)');
const getCodeStmt = verifyDb.prepare('SELECT * FROM verify_codes WHERE code = ?');
const deleteCodeStmt = verifyDb.prepare('DELETE FROM verify_codes WHERE code = ?');
const deleteCodesForDiscordStmt = verifyDb.prepare('DELETE FROM verify_codes WHERE discord_id = ?');
const deleteExpiredCodesStmt = verifyDb.prepare('DELETE FROM verify_codes WHERE expires_at < ?');

const insertVerificationStmt = verifyDb.prepare('INSERT INTO verifications (discord_id, mc_name, verified_at) VALUES (?, ?, ?)');
const getVerificationByDiscordStmt = verifyDb.prepare('SELECT * FROM verifications WHERE discord_id = ?');
const getVerificationByMcStmt = verifyDb.prepare('SELECT * FROM verifications WHERE mc_name = ?');
const deleteVerificationByDiscordStmt = verifyDb.prepare('DELETE FROM verifications WHERE discord_id = ?');

function infoContainer(text) {
  return new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(text)
    );
}

const V2_EPHEMERAL = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral;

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
                `**Bewerbungsphase schließt in:** ${config.bewerbungsphase}\n\n` +
                `**Bewerbungsstatus:** ${config.applications_enabled ? '🟢 Geöffnet' : '🔴 Geschlossen'}`
            )
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addActionRowComponents(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('clan_bewerbung_start')
                    .setLabel('Jetzt bewerben')
                    .setStyle(ButtonStyle.Success)
                    .setDisabled(!config.applications_enabled)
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

        const clan = interaction.options.getString('clan');
        const preis = interaction.options.getString('preis');
        const bewerbungsphase = interaction.options.getString('bewerbungsphase');
        const enabled = interaction.options.getBoolean('bewerbungen');

        if (clan !== null) setCurrentClan(clan);
        if (preis !== null) setJoinPrice(preis);
        if (bewerbungsphase !== null) setApplicationsUntil(bewerbungsphase);
        if (enabled !== null) setApplicationsEnabled(enabled);

        const updated = await updateClanBewerbungsPanel();

        const config = getConfig();

        return interaction.reply({
            flags: V2_EPHEMERAL,
            components: [
                infoContainer(
                    '### ✅ Clan-Konfiguration aktualisiert\n\n' +
                    `**Clan:** ${config.clan}\n` +
                    `**Preis:** ${config.preis}\n` +
                    `**Bewerbungsphase:** ${config.bewerbungsphase}\n` +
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
