const originalLog = console.log;

console.log = function (...args) {
    if (
        typeof args[0] === 'string' &&
        args[0].startsWith('Chunk size is ') &&
        args[0].includes(' but only ') &&
        args[0].includes(' was read ; partial packet')
    ) {
        return;
    }

    originalLog.apply(console, args);
};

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
  LabelBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder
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
    clearPanelMessage,
    addToBlacklist,
    removeFromBlacklist,
    getBlacklistEntry,
    getBlacklist,

} = require('./database');

const voiceTracking = require('./voiceTracking');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

voiceTracking.init(client);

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
// BEWERBUNGSPHASE
// ==========================================

const expiryTimers = new Map();
const applicationThreads = new Map();
const ticketMessages = new Map();
const promotionThreads = new Map();

function parseDuration(input) {
  const match = /^(\d+)\s*([mhdw])$/i.exec(input.trim());

  if (!match) return null;

  const amount = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const milliseconds = { m: 60e3, h: 3600e3, d: 86400e3, w: 604800e3 }[unit];

  if (amount <= 0) return null;

  return amount * milliseconds;
}

function isPhaseOpen(config) {
  if (config.applications_enabled !== 1) return false;
  if (config.applications_until && config.applications_until < Date.now()) return false;
  return true;
}

async function expireApplications() {
  const config = getConfig();

  if (config.applications_enabled !== 1) return;

  setApplicationsEnabled(false);
  console.log('[CLAN PANEL] Bewerbungsphase abgelaufen – automatisch deaktiviert.');

  await updateClanBewerbungsPanel();
}

function scheduleExpiry() {
  const existing = expiryTimers.get('main');

  if (existing) {
    clearTimeout(existing);
    expiryTimers.delete('main');
  }

  const config = getConfig();

  if (config.applications_enabled !== 1 || !config.applications_until) return;

  const remaining = config.applications_until - Date.now();

  if (remaining <= 0) {
    expireApplications();
    return;
  }

  const delay = Math.min(remaining, 2_000_000_000);

  const timer = setTimeout(() => {
    if (getConfig().applications_until - Date.now() > 2_000_000_000) {
      scheduleExpiry();
    } else {
      expiryTimers.delete('main');
      expireApplications();
    }
  }, delay);

  expiryTimers.set('main', timer);
  console.log(`[CLAN PANEL] Ablauf-Timer gesetzt (${new Date(config.applications_until).toISOString()}).`);
}

client.once(Events.ClientReady, () => {
  for (const config of getEnabledConfigs()) {
    scheduleExpiry();
  }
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
    await member.setNickname(member.user.globalName ?? member.user.username, 'Minecraft unverify');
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
    const open = isPhaseOpen(config);

    const until = config.applications_until
        ? `\n**Bewerbungsphase schließt in:** <t:${Math.floor(config.applications_until / 1000)}:f> (<t:${Math.floor(config.applications_until / 1000)}:R>)`
        : '';

    return new ContainerBuilder()

        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '# <:yaykFingerbite:1475143459626160330>  yayk Clan Bewerbung <:yaykFingerbite:1475143459626160330>' 
            )
        )

        .addMediaGalleryComponents(
            new MediaGalleryBuilder()
                .addItems(
                    new MediaGalleryItemBuilder()
                        .setURL('https://yayk-clan-website.flo.asksven.io/yayk.jpg')
                )
        )

        .addSeparatorComponents(
            new SeparatorBuilder()
        )

        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `## ℹ️ Clan-Bewerbung-Informationen\n` +
                `**Clan:** \`${config.clan}\`\n` +
                `**Beitrittspreis:** \`${config.preis}\`` +
                `${until}`
            )
        )

        .addSeparatorComponents(
            new SeparatorBuilder()
        )

        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '## <:FeelsDankMan:1460859192100524189> Dein Weg zu uns\n' +
                '1. Klicke auf den `📝 Jetzt bewerben` Button.\n' +
                '2. Beantworte die Fragen im Bewerbungsformular.\n' +
                '3. Dein persönliches Ticket wird automatisch erstellt.\n' +
                '4. Alles weitere erfährst du im Ticket von unseren Clan leadern.' 
            )
        )

        .addSeparatorComponents(
            new SeparatorBuilder()
        )

        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `### ${open ? '🟢 Bewerbungen geöffnet' : '🔴 Bewerbungen geschlossen'}\n` +
                (open
                    ? 'Du kannst dich aktuell bei uns bewerben!\n-# Wir freuen uns auf deine Bewerbung!'
                    : 'Aktuell nehmen wir keine Bewerbungen entgegen.\n-# Schau später wieder vorbei!')
            )
        )

        .addActionRowComponents(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('clan_bewerbung_start')
                    .setLabel('Jetzt bewerben')
                    .setEmoji('📝')
                    .setStyle(ButtonStyle.Success)
                    .setDisabled(!open),
                new ButtonBuilder()
                    .setCustomId('clan_promotion_start')
                    .setLabel('Clan Aufsteigen')
                    .setEmoji('⬆️')
                    .setStyle(ButtonStyle.Primary),
                new ButtonBuilder()
                    .setCustomId('verify_start')
                    .setLabel('Verify')
                    .setEmoji('🔗')
                    .setStyle(ButtonStyle.Secondary),
                new ButtonBuilder()
                    .setCustomId('clan_member_list_button')
                    .setLabel('Clan-Mitglieder')
                    .setEmoji('📋')
                    .setStyle(ButtonStyle.Secondary)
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


function createVerifyPanelContainer() {
    return new ContainerBuilder()
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '# <:deal:1490328139853725766> Minecraft-Account verifizieren <:deal:1490328139853725766>\n' +
                'Verknüpfe deinen Minecraft-Namen mit Discord'
            )
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '## 📝 So funktioniert es\n' +
                '1. Klicke auf den `🔗 Verifizieren` Button.\n' +
                '2. Du bekommst einen Code angezeigt.\n' +
                '3. Schreibe auf HugoSMP dem Bot dein Code `/msg JSK1905 <CODE>`.\n' +
                '4. Der Bot bestätigt dir die Verknüpfung in Discord und im Spiel.' 
            )
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '-# Nach dem Senden wirst du automatisch verknüpft und dein Nickname wird angepasst.\n' +
                '-# Mit `/unverify` kannst du die Verknüpfung jederzeit trennen.'
            )
        )
        .addActionRowComponents(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('verify_start')
                    .setLabel('Verifizieren')
                    .setEmoji('🔗')
                    .setStyle(ButtonStyle.Primary)
            )
        );
}


function createClanSystemAnnounceContainer() {
    return new ContainerBuilder()
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '# yayk Clan-System\n' +
                '### Übersicht für alle Clan Leader'
            )
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '## 📝 Bewerbungen\n' +
                '- Über das **Bewerbungspanel** können sich Spieler für den aktuell eingestellten Clan bewerben.\n' +
                '- Bei Bewerbungsstart wird ein **privater Thread** erstellt, in dem du und der Bewerber sind.\n' +
                '- **Bewerbung annehmen** gibt dem Bewerber die Clan-Rolle, **Bewerbung ablehnen** öffnet ein Modal für den Grund.\n' +
                '- **Ticket schließen** schließt den Thread (der Bewerber kann es anfragen, muss aber von einem Leader bestätigt werden).\n' +
                '- Nach einer Entscheidung sind Annehmen/Ablehnen deaktiviert.'
            )
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '## ⬆️ Clan-Wechsel (Clan Aufsteigen)\n' +
                '- Mitglieder mit Clan-Rolle können über `Clan Aufsteigen` einen Wechsel in einen anderen Clan anfragen.\n' +
                '- Es wird ein Thread mit den Leadern des Wunsch-Clans und des aktuellen Clans erstellt.\n' +
                '- Beim Annehmen wird die alte Clan-Rolle entfernt und die neue vergeben.'
            )
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '## 🚫 Blacklist\n' +
                '- Mit `/clan-config blacklist user:<@User> [grund:<Text>]` sperrst du jemanden für Bewerbungen.\n' +
                '- Gesperrte User bekommen beim Klick auf `Jetzt bewerben` den Grund angezeigt.\n' +
                '- `/clan-config unblacklist user:<@User>` hebt die Sperre auf.'
            )
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '## 🔊 Voice-Aktivität\n' +
                '- Mitglieder werden automatisch in den Clan-Voice-Channels getrackt.\n' +
                '- Mit `/clan-config voice minimum stunden:<X>` legst du die Mindest-Stunden pro Woche fest.\n' +
                '- Wer das Minimum nicht erreicht, wird montags per **DM** an die Clan Leader gemeldet.'
            )
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '## 🔗 Verify\n' +
                '- Über das **Verify-Panel** können sich Spieler mit ihrem Minecraft-Account verknüpfen.\n' +
                '- `/clan-config voice minimum` regelt die Voice-Stunden.' 
            )
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '-# Bei Fragen melde dich beim Server-Team.'
            )
        );
}


function createClanBewerbungModal() {
    const clanbewerbungmodal = new ModalBuilder()
        .setCustomId('clan_bewerbung_modal')
        .setTitle('yayk Clan Bewerbung');

    const nameMcInput = new TextInputBuilder()
        .setCustomId('ingameName')
        .setLabel('Minecraft Name')
        .setPlaceholder('z.b. PHOENIX318 ')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      const nameTwInput = new TextInputBuilder()
        .setCustomId('twitchName')
        .setLabel('Twitch Name')
        .setPlaceholder('z.b. phoenix-318_ ')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

    const generelInfoInput = new TextInputBuilder()
        .setCustomId('generelInfos')
        .setLabel('Alter, Vermögen, Spielzeit & Clans')
        .setPlaceholder('Format: 16 | 1,2b | 112h | vorheriger Clan')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

    const furtherInfoInput = new TextInputBuilder()
        .setCustomId('furtherInfos')
        .setLabel('Erzähle etwas über dich und deine Stärken')
        .setPlaceholder('Ich bin... Meine Stärken/Schwächen sind...')
        .setStyle(TextInputStyle.Paragraph)
        .setMinLength(50)
        .setMaxLength(500)
        .setRequired(true);

    clanbewerbungmodal.addComponents(
        new ActionRowBuilder().addComponents(nameMcInput),
        new ActionRowBuilder().addComponents(nameTwInput),
        new ActionRowBuilder().addComponents(generelInfoInput),
        new ActionRowBuilder().addComponents(furtherInfoInput)
    );

    return clanbewerbungmodal;
}

function getLeaderRoleIds() {
  return Object.values(CLAN_LEADER_ROLES).filter(Boolean);
}

function isClanLeader(member) {
  return getLeaderRoleIds().some(id => member.roles.cache.has(id));
}

function getClanRoleId() {
  const clan = String(getConfig().clan || '').trim().toLowerCase();
  const key = clan === 'trade' ? 'trader' : clan;
  return CLAN_MEMBER_ROLES[key] || null;
}

function deniedContainer(text = 'Diese Aktion dürfen nur Clan Leader ausführen.') {
  return {
    flags: V2_EPHEMERAL,
    components: [infoContainer(`### ❌ Keine Berechtigung\n${text}`)]
  };
}

function createRejectModal() {
  return new ModalBuilder()
    .setCustomId('clan_bewerbung_reject_modal')
    .setTitle('Bewerbung ablehnen')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('reason')
          .setLabel('Grund der Ablehnung (optional)')
          .setPlaceholder('z. B. zu wenig Aktivität, Passt nicht zum Clan ...')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(false)
          .setMaxLength(500)
      )
    );
}

async function closeTicket(interaction) {
  await interaction.reply({
    flags: V2_EPHEMERAL,
    components: [infoContainer('### 🔒 Ticket wird geschlossen\nDas Ticket wird in **5 Sekunden** geschlossen.')]
  });

  await interaction.channel.send({
    flags: MessageFlags.IsComponentsV2,
    components: [
      new ContainerBuilder().addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `### 🔒 Ticket wird geschlossen\nDieses Ticket wird in **5 Sekunden** geschlossen.\n-# Ausgeführt von <@${interaction.user.id}>`
        )
      )
    ]
  }).catch(() => {});

  const channelId = interaction.channelId;

  setTimeout(async () => {
    try {
      await interaction.channel.delete('Ticket geschlossen');
    } catch (error) {
      console.error('[TICKET] Konnte nicht geschlossen werden:', error.message);
    }

    applicationThreads.delete(channelId);
    ticketMessages.delete(channelId);
    promotionThreads.delete(channelId);
  }, 5000);
}

function getMemberRoleIdForClan(clan) {
  const key = clan === 'TRADE' ? 'trader' : clan;
  return CLAN_MEMBER_ROLES[key] || null;
}

function getLeaderRoleIdForClan(clan) {
  const key = clan === 'TRADE' ? 'TRADE leader' : `${clan} leader`;
  return CLAN_LEADER_ROLES[key] || null;
}

function getCurrentClanFromMember(member) {
  for (const [key, roleId] of Object.entries(CLAN_MEMBER_ROLES)) {
    if (roleId && member?.roles?.cache?.has(roleId)) {
      return key === 'trader' ? 'TRADE' : key;
    }
  }s
  return null;
}

let membersCache = { guildId: null, at: 0, members: null };
const MEMBERS_CACHE_TTL = 5 * 60 * 1000;

async function getGuildMembers(guild) {
  if (
    membersCache.guildId === guild.id &&
    membersCache.members &&
    Date.now() - membersCache.at < MEMBERS_CACHE_TTL
  ) {
    return membersCache.members;
  }

  const members = await guild.members.fetch();
  membersCache = { guildId: guild.id, at: Date.now(), members };

  return members;
}

function createPromotionModal(targetClan) {
  return new ModalBuilder()
    .setCustomId('clan_promotion_modal')
    .setTitle('Clan Aufsteigen')
    .addComponents(
      new LabelBuilder()
        .setLabel(`Warum möchtest du in ${targetClan} aufsteigen?`)
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId('promotion_reason')
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder('Ich möchte aufsteigen, weil...')
            .setRequired(true)
            .setMaxLength(500)
        )
    );
}

const CLAN_HIERARCHY = ['yayk5', 'yayk4', 'yayk3', 'yayk2', 'yayk1', 'yayk0', 'yayk main'];

function getNextHigherClan(clan) {
  const index = CLAN_HIERARCHY.indexOf(clan);
  if (index === -1 || index === CLAN_HIERARCHY.length - 1) return null;
  return CLAN_HIERARCHY[index + 1];
}


async function disableTicketButtons(channel, customIds) {
  const messageId = ticketMessages.get(channel.id);
  if (!messageId) return;

  try {
    const message = await channel.messages.fetch(messageId);

    const raw = message.components.map(component =>
      typeof component.toJSON === 'function' ? component.toJSON() : component
    );

    const disable = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node.components)) node.components.forEach(disable);
      if (node.type === 2 && customIds.includes(node.custom_id)) node.disabled = true;
    };

    raw.forEach(disable);

    await message.edit({
      flags: MessageFlags.IsComponentsV2,
      components: raw
    });
  } catch (error) {
    console.error('[TICKET] Buttons konnten nicht aktualisiert werden:', error.message);
  }
}

client.on(Events.InteractionCreate, async (interaction) => {
  try {
        if (interaction.commandName === 'verify') {
      await handleVerify(interaction);
      return;
    } else if (interaction.commandName === 'unverify') {
      await handleUnverify(interaction);
      return;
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

    if (interaction.commandName === 'setup-verify-panel') {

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

        await interaction.channel.send({
            flags: MessageFlags.IsComponentsV2,
            components: [createVerifyPanelContainer()]
        });

        return interaction.reply({
            flags: V2_EPHEMERAL,
            components: [
                infoContainer(
                    '### ✅ Verify-Panel erstellt\nDas Verify-Panel wurde erfolgreich erstellt.'
                )
            ]
        });
    }

    if (interaction.commandName === 'setup-clan-system-panel') {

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

        await interaction.channel.send({
            flags: MessageFlags.IsComponentsV2,
            components: [createClanSystemAnnounceContainer()]
        });

        return interaction.reply({
            flags: V2_EPHEMERAL,
            components: [
                infoContainer(
                    '### ✅ Erklärungs-Panel erstellt\nDas Clan-System-Panel wurde erfolgreich erstellt.'
                )
            ]
        });
    }

    if (interaction.commandName === 'list-voice-stats-clan-member') {
      if (!AUTHORIZED_USER_IDS.includes(interaction.user.id) && !isClanLeader(interaction.member)) {
        return interaction.reply({
          flags: V2_EPHEMERAL,
          components: [infoContainer('### ❌ Keine Berechtigung\nNur Clan Leader oder Admins dürfen diesen Befehl ausführen.')]
        });
      }

      await interaction.deferReply({ flags: V2_EPHEMERAL });

      const allMembers = await getGuildMembers(interaction.guild);
      const weekStart = voiceTracking.getWeekStart();
      const minimum = voiceTracking.getVoiceMinimum();
      const lines = [];

      for (const [key, roleId] of Object.entries(CLAN_MEMBER_ROLES)) {
        if (!roleId) continue;

        const members = allMembers.filter(member => member.roles.cache.has(roleId));
        if (!members.size) continue;

        const label = key === 'trader' ? 'TRADE' : key;
        lines.push(`### ${label} (${members.size})`);

        const entries = [...members.values()]
          .map(member => ({
            member,
            seconds: voiceTracking.getVoiceSeconds(member.id, weekStart)
          }))
          .sort((a, b) => b.seconds - a.seconds);

        for (const { member, seconds } of entries) {
          const below = minimum > 0 && seconds < minimum * 3600;
          lines.push(
            `${below ? '⚠️' : '✅'} <@${member.id}> – ${voiceTracking.formatDuration(seconds)}`
          );
        }

        lines.push('');
      }

      if (!lines.length) {
        return interaction.editReply({
          flags: V2_EPHEMERAL,
          components: [infoContainer('### ℹ️ Keine Clan-Mitglieder\nEs hat aktuell niemand eine Clan-Rolle.')]
        });
      }

      const header = `## 🔊 Voice-Stunden diese Woche\n` +
        `-# Wochenstart: <t:${Math.floor(weekStart / 1000)}:f>` +
        (minimum > 0 ? ` – Minimum: **${minimum} Std**` : ' – kein Minimum gesetzt') +
        `\n\n`;

      const chunks = [];
      let current = header;

      for (const line of lines) {
        if ((current + '\n' + line).length > 3500) {
          chunks.push(current);
          current = line;
        } else {
          current = `${current}${current ? '\n' : ''}${line}`;
        }
      }
      if (current) chunks.push(current);

      await interaction.editReply({
        flags: V2_EPHEMERAL,
        components: [infoContainer(chunks[0])]
      });

      for (let i = 1; i < chunks.length; i++) {
        await interaction.followUp({
          flags: V2_EPHEMERAL,
          components: [infoContainer(chunks[i])]
        });
      }

      return;
    }

    if (interaction.commandName === 'clan-config') {
        const group = interaction.options.getSubcommandGroup(false);
        const subcommand = interaction.options.getSubcommand();

        const isBlacklistCommand = !group && (subcommand === 'blacklist' || subcommand === 'unblacklist');
        const authorized = AUTHORIZED_USER_IDS.includes(interaction.user.id);

        if (isBlacklistCommand ? !(authorized || isClanLeader(interaction.member)) : !authorized) {
            return interaction.reply({
                flags: V2_EPHEMERAL,
                components: [infoContainer(
                    '### ❌ Keine Berechtigung\nDu bist nicht berechtigt, diesen Befehl auszuführen.'
                )]
            });
        }

        if (group === 'voice') {
            const stunden = interaction.options.getNumber('stunden', true);

            voiceTracking.setVoiceMinimum(stunden);

            return interaction.reply({
                flags: V2_EPHEMERAL,
                components: [infoContainer(
                    `### ✅ Voice-Minimum gesetzt\nAb sofort müssen Clan-Mitglieder **${stunden} Std pro Woche** im Clan-Voice-Channel sein.`
                )]
            });
        }

        if (subcommand === 'clan') {
            setCurrentClan(interaction.options.getString('clan', true));
        } else if (subcommand === 'preis') {
            setJoinPrice(interaction.options.getString('preis', true));
        } else if (subcommand === 'bewerbungen') {
            const enabled = interaction.options.getBoolean('aktiv', true);

            setApplicationsEnabled(enabled);

            if (enabled) {
                scheduleExpiry();
            } else {
                const timer = expiryTimers.get('main');

                if (timer) {
                    clearTimeout(timer);
                    expiryTimers.delete('main');
                }
            }
        } else if (subcommand === 'bewerbungsphase') {
            const input = interaction.options.getString('dauer', true);
            const duration = parseDuration(input);

            if (duration === null) {
                return interaction.reply({
                    flags: V2_EPHEMERAL,
                    components: [
                        infoContainer(
                            '### ❌ Ungültige Dauer\nBitte nutze Angaben wie `30m`, `12h`, `3d` oder `1w`.'
                        )
                    ]
                });
            }

            setApplicationsUntil(duration);
            scheduleExpiry();

        } else if (subcommand === 'blacklist') {
            const user = interaction.options.getUser('user', true);
            const grund = interaction.options.getString('grund') ?? null;

            if (user.bot) {
                return interaction.reply({
                    flags: V2_EPHEMERAL,
                    components: [infoContainer('### ❌ Fehler\nBots können nicht gesperrt werden.')]
                });
            }

            addToBlacklist(user.id, grund);

            return interaction.reply({
                flags: V2_EPHEMERAL,
                components: [infoContainer(
                    '### ✅ User gesperrt\n\n' +
                    `**User:** <@${user.id}>\n` +
                    `**Grund:** ${grund ? `\`\`\`\n${grund}\n\`\`\`` : '*(kein Grund angegeben)*'}`
                )]
            });
        } else if (subcommand === 'unblacklist') {
            const user = interaction.options.getUser('user', true);
            const removed = removeFromBlacklist(user.id);

            return interaction.reply({
                flags: V2_EPHEMERAL,
                components: [infoContainer(
                    removed
                        ? `### ✅ Sperre aufgehoben\n<@${user.id}> kann sich wieder bewerben.`
                        : `### ℹ️ Keine Sperre\n<@${user.id}> war nicht gesperrt.`
                )]
            });
        }

        const updated = await updateClanBewerbungsPanel();
        const config = getConfig();
        const until = config.applications_until
            ? `<t:${Math.floor(config.applications_until / 1000)}:f> (<t:${Math.floor(config.applications_until / 1000)}:R>)`
            : '–';

        return interaction.reply({
            flags: V2_EPHEMERAL,
            components: [
                infoContainer(
                    '### ✅ Clan-Konfiguration aktualisiert\n\n' +
                    `**Clan:** ${config.clan}\n` +
                    `**Preis:** ${config.preis}\n` +
                    `**Bewerbungsphase:** ${until}\n` +
                    `**Bewerbungen:** ${isPhaseOpen(config) ? 'Geöffnet' : 'Geschlossen'}\n\n` +
                    `**Panel:** ${updated ? 'Automatisch aktualisiert' : 'Kein gespeichertes Panel gefunden.'}`
                )
            ]
        });
    }

    if (interaction.isButton() && interaction.customId === 'verify_start') {
      await handleVerify(interaction);
      return;
    }

    if (interaction.isButton() && interaction.customId === 'clan_bewerbung_start') {
    const clanRoleIds = Object.values(CLAN_MEMBER_ROLES).filter(Boolean);
    const hasClanRole = clanRoleIds.some(id => interaction.member.roles.cache.has(id));

    const blacklistEntry = getBlacklistEntry(interaction.user.id);

    if (blacklistEntry) {
      const reason = blacklistEntry.reason
        ? `\n\n**Grund:**\n\`\`\`\n${blacklistEntry.reason}\n\`\`\``
        : '';

      return interaction.reply({
        flags: V2_EPHEMERAL,
        components: [
          infoContainer(
            '### 🚫 Bewerbung gesperrt\nDu bist für Clan-Bewerbungen gesperrt und kannst dich nicht bewerben.' + reason
          )
        ]
      });
    }
    
    if (hasClanRole) {
      return interaction.reply({
        flags: V2_EPHEMERAL,
        components: [
          infoContainer(
            '### ❌ Bereits im Clan\nDu bist bereits Mitglied eines Clans und kannst dich deshalb nicht erneut bewerben.'
          )
        ]
      });
    }

    await interaction.showModal(createClanBewerbungModal());
    }

    if (interaction.isModalSubmit() && interaction.customId === 'clan_bewerbung_modal') {
      console.log('[BEWERBUNG] Modal eingegangen von', interaction.user.tag);

      await interaction.deferReply({ flags: V2_EPHEMERAL });

      try {
        const answers = {
          mc: interaction.fields.getTextInputValue('ingameName'),
          tw: interaction.fields.getTextInputValue('twitchName'),
          infos: interaction.fields.getTextInputValue('generelInfos'),
          weitere: interaction.fields.getTextInputValue('furtherInfos')
        };

        const config = getConfig();

        let channel = config.panel_channel_id
          ? await interaction.client.channels.fetch(config.panel_channel_id).catch(() => null)
          : interaction.channel;

        if (!channel) channel = interaction.channel;

        if (channel?.isThread?.()) channel = channel.parent;

        if (!channel || !channel.isTextBased() || typeof channel.threads?.create !== 'function') {
          return interaction.editReply({
            flags: V2_EPHEMERAL,
            components: [infoContainer(
              '### ❌ Fehler\nDer Kanal für den Thread konnte nicht ermittelt werden.'
            )]
          });
        }

        console.log('[BEWERBUNG] Channel:', channel.id, channel.name, 'Typ:', channel.type);

        const beworbenClan = getConfig().clan;

        const thread = await channel.threads.create({
          name: `${beworbenClan} - ${interaction.user.username}`.slice(0, 100),
          type: ChannelType.PrivateThread,
          autoArchiveDuration: 10080,
          invitable: false,
          reason: `Clan-Bewerbung von ${interaction.user.tag}`
        });

        console.log('[BEWERBUNG] Thread erstellt:', thread.id);

        await thread.members.add(interaction.user.id);
        applicationThreads.set(thread.id, interaction.user.id);

        const leaderRoleIds = Object.values(CLAN_LEADER_ROLES).filter(Boolean);
        const allMembers = await getGuildMembers(interaction.guild);
        const leaderMembers = allMembers.filter(member =>
          leaderRoleIds.some(roleId => member.roles.cache.has(roleId))
        );

        for (const member of leaderMembers.values()) {
          await thread.members.add(member.id).catch(() => {});
        }

        const mentions = leaderRoleIds.map(id => `<@&${id}>`).join(' ');

        const container = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              '# <:peepoHappy:1469461341482782762> Neue Clan Bewerbung <:peepoHappy:1469461341482782762>\n' +
              (mentions ? `-# ||${mentions}||` : '-# Pinge einer der Clan Leader Rollen')
            )
          )
          .addSeparatorComponents(new SeparatorBuilder())
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              '## ℹ️ Bewerber-Informationen\n' +
              `**Discord:** <@${interaction.user.id}>\n` +
              `**Beworben am:** <t:${Math.floor(Date.now() / 1000)}:f>`
            )
          )
          .addSeparatorComponents(new SeparatorBuilder())
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              '## 📝 Angaben\n' +
              `**Minecraft Name**\n\`\`\`\n${answers.mc}\n\`\`\`\n` +
              `**Twitch Name**\n\`\`\`\n${answers.tw}\n\`\`\`\n` +
              `**Allgemeine Infos:**\n\`\`\`\n${answers.infos}\n\`\`\`\n` +
              `**Weitere Infos:**\n\`\`\`\n${answers.weitere}\n\`\`\``
            )
          )
          .addSeparatorComponents(new SeparatorBuilder())
          .addActionRowComponents(
            new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId('clan_bewerbung_accept')
                .setLabel('Bewerbung annehmen')
                .setEmoji('✅')
                .setStyle(ButtonStyle.Success),
              new ButtonBuilder()
                .setCustomId('clan_bewerbung_reject')
                .setLabel('Bewerbung ablehnen')
                .setEmoji('❌')
                .setStyle(ButtonStyle.Danger),
              new ButtonBuilder()
                .setCustomId('clan_bewerbung_close')
                .setLabel('Ticket schließen')
                .setEmoji('🔒')
                .setStyle(ButtonStyle.Secondary),
              new ButtonBuilder()
                .setCustomId('verify_start')
                .setLabel('Verify')
                .setEmoji('🔗')
                .setStyle(ButtonStyle.Secondary)
            )
          );

        const ticketMessage = await thread.send({
          flags: MessageFlags.IsComponentsV2,
          components: [container]
        });

        ticketMessages.set(thread.id, ticketMessage.id);

        return interaction.editReply({
          flags: V2_EPHEMERAL,
          components: [infoContainer(
            `### ✅ Bewerbung eingegangen\nDeine Bewerbung wurde erstellt: <#${thread.id}>\n-# Die Clan Leader prüfen sie so schnell wie möglich.`
          )]
        });
      } catch (error) {
        console.error('[BEWERBUNG] Fehler:', error);

        return interaction.editReply({
          flags: V2_EPHEMERAL,
          components: [infoContainer(
            `### ❌ Fehler\n\`${error.message}\`\n-# Melde dich beim Clan Leader.`
          )]
        }).catch(() => {});
      }
    }

    if (interaction.isButton() && interaction.customId === 'clan_bewerbung_accept') {
      if (!isClanLeader(interaction.member)) return interaction.reply(deniedContainer());

      const promotion = promotionThreads.get(interaction.channelId);

      if (promotion) {
        try {
          const member = await interaction.guild.members.fetch(promotion.userId);
          const oldRoleId = getMemberRoleIdForClan(promotion.fromClan);
          const newRoleId = getMemberRoleIdForClan(promotion.toClan);

          if (!newRoleId) {
            return interaction.reply({
              flags: V2_EPHEMERAL,
              components: [infoContainer('### ❌ Fehler\nDie Ziel-Clan-Rolle ist nicht konfiguriert.')]
            });
          }

          if (oldRoleId && member.roles.cache.has(oldRoleId)) {
            await member.roles.remove(oldRoleId, 'Clan-Wechsel');
          }

          await member.roles.add(newRoleId, 'Clan-Wechsel');

          await disableTicketButtons(interaction.channel, ['clan_bewerbung_accept', 'clan_bewerbung_reject']);

          await interaction.channel.send({
            flags: MessageFlags.IsComponentsV2,
            components: [
              new ContainerBuilder().addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                  `### ✅ Wechsel angenommen\n<@${promotion.userId}> wurde von <@${interaction.user.id}> von **${promotion.fromClan}** nach **${promotion.toClan}** verschoben.`
                )
              )
            ]
          });

          return interaction.reply({
            flags: V2_EPHEMERAL,
            components: [infoContainer(`### ✅ Aufgenommen\n<@${promotion.userId}> ist jetzt in **${promotion.toClan}**.`)]
          });
        } catch (error) {
          console.error('[WECHSEL] Rollen konnten nicht geändert werden:', error.message);
          return interaction.reply({
            flags: V2_EPHEMERAL,
            components: [infoContainer(`### ❌ Fehler\nRollen konnten nicht geändert werden.\n\`${error.message}\``)]
          });
        }
      }

      const applicantId = applicationThreads.get(interaction.channelId);
      const roleId = getClanRoleId();

      if (!applicantId) {
        return interaction.reply({
          flags: V2_EPHEMERAL,
          components: [infoContainer('### ❌ Fehler\nDer Bewerber konnte nicht ermittelt werden (Bot-Neustart seit Bewerbung?).')]
        });
      }

      if (!roleId) {
        return interaction.reply({
          flags: V2_EPHEMERAL,
          components: [infoContainer('### ❌ Fehler\nFür den aktuell eingestellten Clan ist keine Rolle hinterlegt.')]
        });
      }

      try {
        const member = await interaction.guild.members.fetch(applicantId);
        await member.roles.add(roleId, 'Clan-Bewerbung angenommen');

        await disableTicketButtons(interaction.channel, ['clan_bewerbung_accept', 'clan_bewerbung_reject']);

        await interaction.channel.send({
          flags: MessageFlags.IsComponentsV2,
          components: [
            new ContainerBuilder().addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                `### ✅ Bewerbung angenommen\n<@${applicantId}> wurde von <@${interaction.user.id}> in den Clan **${getConfig().clan}** aufgenommen.`
              )
            )
          ]
        });

        return interaction.reply({
          flags: V2_EPHEMERAL,
          components: [infoContainer(`### ✅ Aufgenommen\n<@${applicantId}> hat die Clan-Rolle erhalten.`)]
        });
      } catch (error) {
        console.error('[BEWERBUNG] Rolle konnte nicht vergeben werden:', error.message);
        return interaction.reply({
          flags: V2_EPHEMERAL,
          components: [infoContainer(`### ❌ Fehler\nRolle konnte nicht vergeben werden.\n\`${error.message}\``)]
        });
      }
    }

    if (interaction.isButton() && interaction.customId === 'clan_bewerbung_reject') {
      if (!isClanLeader(interaction.member)) return interaction.reply(deniedContainer());

      return interaction.showModal(createRejectModal());
    }

    if (interaction.isModalSubmit() && interaction.customId === 'clan_bewerbung_reject_modal') {
      if (!isClanLeader(interaction.member)) return interaction.reply(deniedContainer());

      const reason = (interaction.fields.getTextInputValue('reason') || '').trim();
      const applicantId = applicationThreads.get(interaction.channelId);
      const promotion = promotionThreads.get(interaction.channelId);
      const headline = promotion ? '❌ Wechsel abgelehnt' : '❌ Bewerbung abgelehnt';
      const subject = promotion
        ? `${applicantId ? `<@${applicantId}>` : 'Der Bewerber'} darf nicht von **${promotion.fromClan}** nach **${promotion.toClan}** wechseln.`
        : `${applicantId ? `<@${applicantId}>` : 'Der Bewerber'} wurde abgelehnt.`;

      await interaction.channel.send({
        flags: MessageFlags.IsComponentsV2,
        components: [
          new ContainerBuilder().addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              `### ${headline}\n` +
              `Ausgeführt von <@${interaction.user.id}>.\n` +
              `${subject}\n\n` +
              `**Grund:**\n${reason ? `\`\`\`\n${reason}\n\`\`\`` : '*(kein Grund angegeben)*'}`
            )
          )
        ]
      });

      await disableTicketButtons(interaction.channel, ['clan_bewerbung_accept', 'clan_bewerbung_reject']);

      return interaction.reply({
        flags: V2_EPHEMERAL,
        components: [infoContainer('### ✅ Ablehnung gesendet\nDie Ablehnung wurde im Ticket gepostet.')]
      });
    }

    if (interaction.isButton() && interaction.customId === 'clan_bewerbung_close') {
      if (isClanLeader(interaction.member)) {
        return closeTicket(interaction);
      }

      const applicantId = applicationThreads.get(interaction.channelId);

      if (!applicantId || applicantId !== interaction.user.id) {
        return interaction.reply(deniedContainer('Nur Clan Leader oder der Bewerber dieses Tickets dürfen es schließen.'));
      }

      await interaction.reply({
        flags: V2_EPHEMERAL,
        components: [infoContainer('### 🔒 Schließung angefragt\nEin Clan Leader muss das Schließen noch bestätigen.')]
      });

      return interaction.channel.send({
        flags: MessageFlags.IsComponentsV2,
        components: [
          new ContainerBuilder()
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                `### 🔒 Ticket schließen?\n<@${interaction.user.id}> möchte dieses Ticket schließen.\n-# Ein Clan Leader muss das bestätigen.`
              )
            )
            .addSeparatorComponents(new SeparatorBuilder())
            .addActionRowComponents(
              new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                  .setCustomId('clan_bewerbung_close_confirm')
                  .setLabel('Schließen bestätigen')
                  .setEmoji('🔒')
                  .setStyle(ButtonStyle.Danger)
              )
            )
        ]
      });
    }

    if (interaction.isButton() && interaction.customId === 'clan_bewerbung_close_confirm') {
      if (!isClanLeader(interaction.member)) return interaction.reply(deniedContainer());

      return closeTicket(interaction);
    }

    if (interaction.isButton() && interaction.customId === 'clan_promotion_start') {
      const currentClan = getCurrentClanFromMember(interaction.member);

      if (!currentClan) {
        return interaction.reply({
          flags: V2_EPHEMERAL,
          components: [infoContainer('### ❌ Kein Clan\nDu bist in keinem Clan und kannst deshalb nicht aufsteigen.')]
        });
      }

      const targetClan = getNextHigherClan(currentClan);

      if (!targetClan) {
        return interaction.reply({
          flags: V2_EPHEMERAL,
          components: [infoContainer('### ℹ️ Höchster Clan\nDu bist bereits im höchsten Clan – weiter geht es nicht.')]
        });
      }

      return interaction.showModal(createPromotionModal(targetClan));
    }

    if (interaction.isModalSubmit() && interaction.customId === 'clan_promotion_modal') {
      await interaction.deferReply({ flags: V2_EPHEMERAL });

      try {
        const reason = interaction.fields.getTextInputValue('promotion_reason');
        const currentClan = getCurrentClanFromMember(interaction.member);
        const targetClan = currentClan ? getNextHigherClan(currentClan) : null;

        if (!currentClan) {
          return interaction.editReply({
            flags: V2_EPHEMERAL,
            components: [infoContainer('### ❌ Kein Clan\nDu bist in keinem Clan mehr und kannst nicht aufsteigen.')]
          });
        }

        const targetRoleId = getMemberRoleIdForClan(targetClan);

        if (!targetRoleId || interaction.member.roles.cache.has(targetRoleId)) {
          return interaction.editReply({
            flags: V2_EPHEMERAL,
            components: [infoContainer('### ❌ Bereits im Clan\nDu bist bereits Mitglied dieses Clans.')]
          });
        }

        const config = getConfig();

        let channel = config.panel_channel_id
          ? await interaction.client.channels.fetch(config.panel_channel_id).catch(() => null)
          : interaction.channel;

        if (!channel) channel = interaction.channel;
        if (channel?.isThread?.()) channel = channel.parent;

        if (!channel || !channel.isTextBased() || typeof channel.threads?.create !== 'function') {
          return interaction.editReply({
            flags: V2_EPHEMERAL,
            components: [infoContainer('### ❌ Fehler\nDer Kanal für den Thread konnte nicht ermittelt werden.')]
          });
        }

          const thread = await channel.threads.create({
          name: `${currentClan} -> ${targetClan} - ${interaction.user.username}`.slice(0, 100),
          type: ChannelType.PrivateThread,
          autoArchiveDuration: 10080,
          invitable: false,
          reason: `Clan-Wechsel von ${interaction.user.tag}`
        });

        await thread.members.add(interaction.user.id);

        const leaderRoleIds = [
          getLeaderRoleIdForClan(currentClan),
          getLeaderRoleIdForClan(targetClan)
        ].filter(Boolean);

        const allMembers = await getGuildMembers(interaction.guild);
        const leaderMembers = allMembers.filter(member =>
          leaderRoleIds.some(roleId => member.roles.cache.has(roleId))
        );

        for (const member of leaderMembers.values()) {
          await thread.members.add(member.id).catch(() => {});
        }

        const mentions = leaderRoleIds.map(id => `<@&${id}>`).join(' ');
        const verification = getVerificationByDiscordStmt.get(interaction.user.id);
        const mcName = verification ? verification.mc_name : 'Nicht verifiziert';

        const container = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              '# <:peepoHappy:1469461341482782762> Neue Clan-Wechsel Anfrage <:peepoHappy:1469461341482782762>\n' +
              (mentions ? `-# ||${mentions}||` : '-# Pinge einer der Clan Leader Rollen')
            )
          )
          .addSeparatorComponents(new SeparatorBuilder())
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              '## ℹ️ Bewerber-Informationen\n' +
              `**Discord:** <@${interaction.user.id}>\n` +
              `**Minecraft:** \`${mcName}\`\n` +
              `**Gestellt am:** <t:${Math.floor(Date.now() / 1000)}:f>`
            )
          )
          .addSeparatorComponents(new SeparatorBuilder())
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              '## 📝 Angaben\n' +
              `**Aktueller Clan:**\n\`\`\`\n${currentClan}\n\`\`\`\n` +
              `**Wunsch-Clan:**\n\`\`\`\n${targetClan}\n\`\`\`\n` +
              `**Begründung:**\n\`\`\`\n${reason}\n\`\`\``
            )
          )
          .addSeparatorComponents(new SeparatorBuilder())
          .addActionRowComponents(
            new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId('clan_bewerbung_accept')
                .setLabel('Wechsel annehmen')
                .setEmoji('✅')
                .setStyle(ButtonStyle.Success),
              new ButtonBuilder()
                .setCustomId('clan_bewerbung_reject')
                .setLabel('Wechsel ablehnen')
                .setEmoji('❌')
                .setStyle(ButtonStyle.Danger),
              new ButtonBuilder()
                .setCustomId('clan_bewerbung_close')
                .setLabel('Ticket schließen')
                .setEmoji('🔒')
                .setStyle(ButtonStyle.Secondary)
            )
          );

        const ticketMessage = await thread.send({
          flags: MessageFlags.IsComponentsV2,
          components: [container]
        });

        ticketMessages.set(thread.id, ticketMessage.id);
        applicationThreads.set(thread.id, interaction.user.id);
        promotionThreads.set(thread.id, {
          userId: interaction.user.id,
          fromClan: currentClan,
          toClan: targetClan
        });

        return interaction.editReply({
          flags: V2_EPHEMERAL,
          components: [infoContainer(
            `### ✅ Anfrage eingegangen\nDeine Wechsel-Anfrage wurde erstellt: <#${thread.id}>\n-# Die Clan Leader prüfen sie so schnell wie möglich.`
          )]
        });
      } catch (error) {
        console.error('[WECHSEL] Fehler:', error);

        return interaction.editReply({
          flags: V2_EPHEMERAL,
          components: [infoContainer(
            `### ❌ Fehler\n\`${error.message}\`\n-# Melde dich beim Clan Leader.`
          )]
        }).catch(() => {});
      }
    }

    if (interaction.isButton() && interaction.customId === 'clan_member_list_button') {
      const options = Object.entries(CLAN_MEMBER_ROLES)
        .filter(([, roleId]) => Boolean(roleId))
        .map(([key]) =>
          new StringSelectMenuOptionBuilder()
            .setLabel(key === 'trader' ? 'TRADE' : key)
            .setValue(key)
        );

      if (!options.length) {
        return interaction.reply({
          flags: V2_EPHEMERAL,
          components: [infoContainer('### ❌ Fehler\nEs sind keine Clan-Rollen konfiguriert.')]
        });
      }

      return interaction.reply({
        flags: V2_EPHEMERAL,
        components: [
          new ContainerBuilder()
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                '### 📋 Clan-Mitglieder anzeigen\nWelchen Clan möchtest du sehen?'
              )
            )
            .addActionRowComponents(
              new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                  .setCustomId('clan_member_list_select')
                  .setPlaceholder('Clan wählen')
                  .addOptions(options)
              )
            )
        ]
      });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'clan_member_list_select') {
      await interaction.deferUpdate();

      const clanKey = interaction.values[0];
      const roleId = CLAN_MEMBER_ROLES[clanKey];
      const leaderRoleId = getLeaderRoleIdForClan(clanKey);

      if (!roleId) {
        await interaction.followUp({
          flags: V2_EPHEMERAL,
          components: [infoContainer('### ❌ Fehler\nFür diesen Clan ist keine Rolle konfiguriert.')]
        });
        return;
      }

      const allMembers = await getGuildMembers(interaction.guild);
      const members = [...allMembers.filter(m => m.roles.cache.has(roleId)).values()]
        .sort((a, b) => a.displayName.localeCompare(b.displayName));

      const lines = [];

      for (const m of members) {
        const v = getVerificationByDiscordStmt.get(m.id);
        const isLeader = leaderRoleId && m.roles.cache.has(leaderRoleId);
        lines.push(
          `${isLeader ? '👑' : '•'} ${m.displayName}${v ? ` – ✅ \`${v.mc_name}\`` : ' – ❌ nicht verifiziert'}`
        );
      }

      const label = clanKey === 'trader' ? 'TRADE' : clanKey;

      await interaction.followUp({
        flags: V2_EPHEMERAL,
        components: [infoContainer(
          `## 📋 Mitglieder – ${label} (${members.length})\n` +
          (members.length ? lines.join('\n') : 'In diesem Clan ist aktuell niemand.') +
          '\n-# 👑 = Clan Leader · ✅ = verifiziert (MC-Name)'
        )]
      });

      return;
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

            let nickname = `${member.user.globalName ?? member.user.username} (${mcName})`;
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