require('dotenv').config();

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

const pendingApplications = new Map();
const expiryTimers = new Map();

function log(...args) {
  console.log(`[${new Date().toISOString()}]`, ...args);
}

function parsePrice(input) {
  const match = /^(\d+(?:[.,]\d+)?)\s*([kmb])?$/i.exec(input.trim());

  if (!match) return null;

  const value = parseFloat(match[1].replace(',', '.'));
  const suffix = (match[2] || '').toLowerCase();
  const multiplier = { k: 1e3, m: 1e6, b: 1e9 }[suffix] || 1;

  return Math.round(value * multiplier);
}

function formatPrice(value) {
  return value.toLocaleString('de-DE');
}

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

function buildClanPanel(config) {
  const enabled = isPhaseOpen(config);
  const clan = config.current_clan || 'Kein Clan festgelegt';
  const until = config.applications_until
    ? `\n**Bewerbungen bis:** <t:${Math.floor(config.applications_until / 1000)}:f> (<t:${Math.floor(config.applications_until / 1000)}:R>)`
    : '';

  const container = new ContainerBuilder()
    .setAccentColor(enabled ? 0x57F287 : 0xED4245)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent('## yayk Clan Bewerbung'),
      new TextDisplayBuilder().setContent(
        'Möchtest du einem unserer Clans beitreten? Dann bewirb dich jetzt!\n\n' +
        `**Clan:** ${clan}\n` +
        `**Beitrittspreis:** ${formatPrice(config.join_price)}${until}\n` +
        `**Status:** ${enabled ? 'Bewerbungen geöffnet' : 'Bewerbungen geschlossen'}\n\n` +
        'Der Beitrittspreis wird vom Clan Leader überprüft.'
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('clan_apply')
          .setLabel('Jetzt bewerben')
          .setStyle(ButtonStyle.Success)
          .setDisabled(!enabled)
      )
    );

  return container;
}

function buildInfoPanel(config, enabled) {
  const clan = config.current_clan || 'Kein Clan festgelegt';
  const until = config.applications_until
    ? `\n**Bewerbungen bis:** <t:${Math.floor(config.applications_until / 1000)}:f> (<t:${Math.floor(config.applications_until / 1000)}:R>)`
    : '';

  const container = new ContainerBuilder()
    .setAccentColor(enabled ? 0x57F287 : 0xED4245)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        enabled
          ? '## Bewerbungen wieder geöffnet\nDie Clan-Bewerbung ist ab sofort wieder aktiv. Ihr könnt euch jetzt über das Panel bewerben.\n\n' +
            `**Clan:** ${clan}\n` +
            `**Beitrittspreis:** ${formatPrice(config.join_price)}${until}`
          : '## Bewerbungen geschlossen\nDie Clan-Bewerbung ist beendet. Ihr könnt euch aktuell nicht mehr bewerben.'
      )
    );

  return container;
}

async function updatePanel(guildId) {
  const config = getConfig(guildId);

  if (!config.panel_channel_id || !config.panel_message_id) return false;

  try {
    const channel = await client.channels.fetch(config.panel_channel_id);
    const message = await channel.messages.fetch(config.panel_message_id);

    await message.edit({
      components: [buildClanPanel(config)],
      flags: MessageFlags.IsComponentsV2
    });

    log(`Panel aktualisiert (Guild ${guildId}).`);
    return true;
  } catch (error) {
    log(`Panel konnte nicht aktualisiert werden (Guild ${guildId}): ${error.message}`);
    clearPanelMessage(guildId);
    return false;
  }
}

async function sendInfoPanel(guildId, enabled) {
  const config = getConfig(guildId);

  if (!config.panel_channel_id) return;

  try {
    const channel = await client.channels.fetch(config.panel_channel_id);

    if (!channel || !channel.isTextBased()) return;

    await channel.send({
      components: [buildInfoPanel(config, enabled)],
      flags: MessageFlags.IsComponentsV2
    });

    log(`Info-Panel gesendet (Guild ${guildId}).`);
  } catch (error) {
    log(`Info-Panel konnte nicht gesendet werden (Guild ${guildId}): ${error.message}`);
  }
}

async function expireApplications(guildId) {
  const config = getConfig(guildId);

  if (config.applications_enabled !== 1) return;

  setApplicationsEnabled(guildId, false);
  log(`Bewerbungsphase abgelaufen – automatisch deaktiviert (Guild ${guildId}).`);

  await updatePanel(guildId);
  await sendInfoPanel(guildId, false);
}

function scheduleExpiry(guildId) {
  const existing = expiryTimers.get(guildId);

  if (existing) {
    clearTimeout(existing);
    expiryTimers.delete(guildId);
  }

  const config = getConfig(guildId);

  if (config.applications_enabled !== 1 || !config.applications_until) return;

  const remaining = config.applications_until - Date.now();

  if (remaining <= 0) {
    expireApplications(guildId);
    return;
  }

  const delay = Math.min(remaining, 2_000_000_000);

  const timer = setTimeout(() => {
    if (getConfig(guildId).applications_until - Date.now() > 2_000_000_000) {
      scheduleExpiry(guildId);
    } else {
      expiryTimers.delete(guildId);
      expireApplications(guildId);
    }
  }, delay);

  expiryTimers.set(guildId, timer);
  log(`Ablauf-Timer gesetzt für Guild ${guildId} (${new Date(config.applications_until).toISOString()}).`);
}

client.once(Events.ClientReady, () => {
  console.log(`Logged in as: ${client.user.tag}`);

  for (const config of getEnabledConfigs()) {
    scheduleExpiry(config.guild_id);
  }
});

function buildApplicationModalOne() {
  return new ModalBuilder()
    .setCustomId('clan_apply_modal_1')
    .setTitle('Clan-Bewerbung (1/2)')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('names')
          .setLabel('Ingame-Name und Twitch-Name')
          .setPlaceholder('z.B. Ingame: JSK1905 | Twitch: jsk1905')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMinLength(3)
          .setMaxLength(100)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('age')
          .setLabel('Alter')
          .setPlaceholder('z.B. 16')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMinLength(1)
          .setMaxLength(3)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('wealth')
          .setLabel('Gesamtvermögen')
          .setPlaceholder('z.B. 150m (Gesamtwert aller Items + Geld)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMinLength(1)
          .setMaxLength(50)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('playtime')
          .setLabel('Gesamtspielzeit')
          .setPlaceholder('z.B. 450 Stunden')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMinLength(1)
          .setMaxLength(50)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('activity')
          .setLabel('Aktivität im Clan')
          .setPlaceholder('z.B. Wie oft bist du online? Wie beteiligst du dich (Events, Grinding, Farming, PvP)?')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMinLength(3)
          .setMaxLength(500)
      )
    );
}

function buildApplicationModalTwo() {
  return new ModalBuilder()
    .setCustomId('clan_apply_modal_2')
    .setTitle('Clan-Bewerbung (2/2)')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('strengths')
          .setLabel('Stärken & Schwächen')
          .setPlaceholder('z.B. Stärken: PvP, Farmen, Kommunikation | Schwächen: Geduld, Bauen')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMinLength(3)
          .setMaxLength(500)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('previous_clans')
          .setLabel('Vorherige Clans (optional)')
          .setPlaceholder('z.B. yayk3, andere Clans – oder leer lassen')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(200)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('character')
          .setLabel('Etwas zur Person / Charakter')
          .setPlaceholder('z.B. Wie bist du drauf? Wie gehst du mit anderen um? Hobbies außerhalb von Minecraft?')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMinLength(3)
          .setMaxLength(500)
      )
    );
}

function buildApplicationThreadMessage(application, userId) {
  const container = new ContainerBuilder()
    .setAccentColor(0x6d4aff)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent('## Neue Clan-Bewerbung'),
      new TextDisplayBuilder().setContent(`<@${userId}> – Bewerbung eingegangen.`),
      new TextDisplayBuilder().setContent(
        `**Ingame-Name / Twitch-Name:** ${application.names}\n` +
        `**Alter:** ${application.age}\n` +
        `**Gesamtvermögen:** ${application.wealth}\n` +
        `**Gesamtspielzeit:** ${application.playtime}`
      ),
      new TextDisplayBuilder().setContent(`**Aktivität im Clan:**\n${application.activity}`),
      new TextDisplayBuilder().setContent(`**Stärken & Schwächen:**\n${application.strengths}`),
      new TextDisplayBuilder().setContent(`**Vorherige Clans:** ${application.previousClans || '(keine Angabe)'}`),
      new TextDisplayBuilder().setContent(`**Zur Person / Charakter:**\n${application.character}`)
    );

  return container;
}

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isButton() && interaction.customId === 'clan_apply') {
    log(`Bewerbungs-Button geklickt von ${interaction.user.tag} (${interaction.user.id}).`);

    const config = getConfig(interaction.guildId);

    if (!isPhaseOpen(config)) {
      return interaction.reply({
        content: 'Die Bewerbungsphase ist aktuell geschlossen.',
        flags: MessageFlags.Ephemeral
      });
    }

    pendingApplications.delete(interaction.user.id);
    log(`Modal 1 geöffnet für ${interaction.user.tag}.`);

    return interaction.showModal(buildApplicationModalOne());
  }

  if (interaction.isModalSubmit() && interaction.customId === 'clan_apply_modal_1') {
    pendingApplications.set(interaction.user.id, {
      names: interaction.fields.getTextInputValue('names'),
      age: interaction.fields.getTextInputValue('age'),
      wealth: interaction.fields.getTextInputValue('wealth'),
      playtime: interaction.fields.getTextInputValue('playtime'),
      activity: interaction.fields.getTextInputValue('activity')
    });

    log(`Modal 1 abgeschickt von ${interaction.user.tag}:`, pendingApplications.get(interaction.user.id));

    return interaction.reply({
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('clan_apply_step2')
            .setLabel('Weiter zu Schritt 2')
            .setStyle(ButtonStyle.Primary)
        )
      ],
      flags: MessageFlags.Ephemeral
    });
  }

    if (interaction.isButton() && interaction.customId === 'clan_apply_step2') {
    if (!pendingApplications.has(interaction.user.id)) {
      return interaction.reply({
        content: 'Deine Bewerbung ist abgelaufen. Bitte starte über das Panel neu.',
        flags: MessageFlags.Ephemeral
      });
    }

    const config = getConfig(interaction.guildId);

    if (!isPhaseOpen(config)) {
      return interaction.reply({
        content: 'Die Bewerbungsphase ist aktuell geschlossen.',
        flags: MessageFlags.Ephemeral
      });
    }

    log(`Modal 2 geöffnet für ${interaction.user.tag}.`);

    return interaction.showModal(buildApplicationModalTwo());
  }

  if (interaction.isModalSubmit() && interaction.customId === 'clan_apply_modal_2') {
    const first = pendingApplications.get(interaction.user.id) || {};

    const application = {
      ...first,
      strengths: interaction.fields.getTextInputValue('strengths'),
      previousClans: interaction.fields.getTextInputValue('previous_clans') || '(keine Angabe)',
      character: interaction.fields.getTextInputValue('character')
    };

    pendingApplications.delete(interaction.user.id);

    log(`Bewerbung abgeschickt von ${interaction.user.tag} (${interaction.user.id}):`, application);

    try {
      const channel = interaction.channel;

      const thread = await channel.threads.create({
        name: `Bewerbung - ${interaction.user.username}`.slice(0, 100),
        type: ChannelType.PrivateThread,
        autoArchiveDuration: 10080,
        invitable: false,
        reason: `Clan-Bewerbung von ${interaction.user.tag}`
      });

      await thread.members.add(interaction.user.id);

      const leaderRoleIds = Object.values(CLAN_LEADER_ROLES).filter(Boolean);
      const mentions = leaderRoleIds.map(id => `<@&${id}>`).join(' ');

      await thread.send({
        components: [
          new ContainerBuilder()
            .setAccentColor(0x6d4aff)
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(mentions ? `Zur Prüfung: ${mentions}` : 'Zur Prüfung:'),
              new TextDisplayBuilder().setContent('## Neue Clan-Bewerbung'),
              new TextDisplayBuilder().setContent(`<@${interaction.user.id}> – Bewerbung eingegangen.`),
              new TextDisplayBuilder().setContent(
                `**Ingame-Name / Twitch-Name:** ${application.names}\n` +
                `**Alter:** ${application.age}\n` +
                `**Gesamtvermögen:** ${application.wealth}\n` +
                `**Gesamtspielzeit:** ${application.playtime}`
              ),
              new TextDisplayBuilder().setContent(`**Aktivität im Clan:**\n${application.activity}`),
              new TextDisplayBuilder().setContent(`**Stärken & Schwächen:**\n${application.strengths}`),
              new TextDisplayBuilder().setContent(`**Vorherige Clans:** ${application.previousClans}`),
              new TextDisplayBuilder().setContent(`**Zur Person / Charakter:**\n${application.character}`)
            )
        ],
        flags: MessageFlags.IsComponentsV2
      });

      log(`Privater Thread ${thread.id} für Bewerbung von ${interaction.user.tag} erstellt.`);

      return interaction.reply({
        content: `Danke für deine Bewerbung! Sie wird im Thread <#${thread.id}> vom Clan Leader geprüft.`,
        flags: MessageFlags.Ephemeral
      });
    } catch (error) {
      log(`Thread konnte nicht erstellt werden: ${error.message}`);

      return interaction.reply({
        content: 'Deine Bewerbung konnte nicht eingereicht werden. Bitte melde dich beim Clan Leader.',
        flags: MessageFlags.Ephemeral
      });
    }
  }

  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName !== 'setup-clan-panel' && interaction.commandName !== 'config-clan') return;

  log(`Command /${interaction.commandName} von ${interaction.user.tag} (${interaction.user.id}) ausgeführt.`);

  if (!AUTHORIZED_USER_IDS.includes(interaction.user.id)) {
    log(`Zugriff verweigert für ${interaction.user.tag}.`);
    return interaction.reply({
      content: 'Du bist nicht berechtigt, diesen Befehl zu nutzen.',
      flags: MessageFlags.Ephemeral
    });
  }

  if (!interaction.inGuild()) {
    return interaction.reply({
      content: 'Dieser Befehl kann nur auf einem Server genutzt werden.',
      flags: MessageFlags.Ephemeral
    });
  }

  const guildId = interaction.guildId;

  if (interaction.commandName === 'setup-clan-panel') {
    if (getConfig(guildId).panel_message_id) {
      const updated = await updatePanel(guildId);

      if (updated) {
        return interaction.reply({
          content: 'Das bestehende Panel wurde aktualisiert.',
          flags: MessageFlags.Ephemeral
        });
      }
    }

    const config = getConfig(guildId);
    const message = await interaction.channel.send({
      components: [buildClanPanel(config)],
      flags: MessageFlags.IsComponentsV2
    });

    setPanelMessage(guildId, message.channelId, message.id);
    log(`Neues Panel erstellt (Guild ${guildId}, Message ${message.id}).`);

    return interaction.reply({
      content: 'Das Clan-Bewerbungs-Panel wurde gesendet.',
      flags: MessageFlags.Ephemeral
    });
  }

  const subcommand = interaction.options.getSubcommand();

  if (subcommand === 'set-clan') {
    const clan = interaction.options.getString('clan');

    setCurrentClan(guildId, clan);
    log(`Clan gesetzt: ${clan} (Guild ${guildId}).`);
    const updated = await updatePanel(guildId);

    return interaction.reply({
      content: `Der aktuelle Clan ist jetzt **${clan}**.` + (updated ? ' Das Panel wurde aktualisiert.' : ''),
      flags: MessageFlags.Ephemeral
    });
  }

  if (subcommand === 'set-price') {
    const input = interaction.options.getString('preis');
    const price = parsePrice(input);

    if (price === null) {
      return interaction.reply({
        content: 'Ungültiger Preis. Beispiele: `50`, `50m`, `2k` oder `1b`.',
        flags: MessageFlags.Ephemeral
      });
    }

    setJoinPrice(guildId, price);
    log(`Preis gesetzt: ${price} (Guild ${guildId}).`);
    const updated = await updatePanel(guildId);

    return interaction.reply({
      content: `Der Beitrittspreis ist jetzt **${formatPrice(price)}**.` + (updated ? ' Das Panel wurde aktualisiert.' : ''),
      flags: MessageFlags.Ephemeral
    });
  }

  if (subcommand === 'set-duration') {
    const input = interaction.options.getString('dauer');
    const duration = parseDuration(input);

    if (duration === null) {
      return interaction.reply({
        content: 'Ungültige Dauer. Beispiele: `30m`, `12h`, `3d` oder `1w`.',
        flags: MessageFlags.Ephemeral
      });
    }

    const until = Date.now() + duration;
    setApplicationsUntil(guildId, until);
    scheduleExpiry(guildId);
    log(`Bewerbungsphase bis ${new Date(until).toISOString()} gesetzt (Guild ${guildId}).`);
    const updated = await updatePanel(guildId);

    return interaction.reply({
      content: `Die Bewerbungsphase läuft bis <t:${Math.floor(until / 1000)}:f> (<t:${Math.floor(until / 1000)}:R>).` + (updated ? ' Das Panel wurde aktualisiert.' : ''),
      flags: MessageFlags.Ephemeral
    });
  }

  if (subcommand === 'toggle') {
    const config = getConfig(guildId);
    const option = interaction.options.getBoolean('aktiv');
    const enabled = option == null ? config.applications_enabled !== 1 : option;

    setApplicationsEnabled(guildId, enabled);

    if (enabled) {
      scheduleExpiry(guildId);
    } else {
      const timer = expiryTimers.get(guildId);

      if (timer) {
        clearTimeout(timer);
        expiryTimers.delete(guildId);
      }
    }

    log(`Bewerbung ${enabled ? 'aktiviert' : 'deaktiviert'} (Guild ${guildId}).`);
    await updatePanel(guildId);

    await interaction.reply({
      content: `Die Clan-Bewerbung ist jetzt **${enabled ? 'aktiviert' : 'deaktiviert'}**.`,
      flags: MessageFlags.Ephemeral
    });

    return sendInfoPanel(guildId, enabled);
  }
});

client.login(process.env.DISCORD_BOT_TOKEN);
