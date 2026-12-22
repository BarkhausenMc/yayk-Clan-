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
  setCurrentClan,
  setJoinPrice,
  setApplicationsEnabled,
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

client.once(Events.ClientReady, () => {
  console.log(`Logged in as: ${client.user.tag}`);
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

function buildClanPanel(config) {
  const enabled = config.applications_enabled === 1;
  const clan = config.current_clan || 'Kein Clan festgelegt';

  const container = new ContainerBuilder()
    .setAccentColor(enabled ? 0x57F287 : 0xED4245)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent('## yayk Clan Bewerbung'),
      new TextDisplayBuilder().setContent(
        'Möchtest du einem unserer Clans beitreten? Dann bewirb dich jetzt!\n\n' +
        `**Clan:** ${clan}\n` +
        `**Beitrittspreis:** ${formatPrice(config.join_price)}\n` +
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

function buildInfoPanel(enabled) {
  const container = new ContainerBuilder()
    .setAccentColor(enabled ? 0x57F287 : 0xED4245)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        enabled
          ? '## Bewerbungen wieder geöffnet\nDie Clan-Bewerbung ist ab sofort wieder aktiv. Ihr könnt euch jetzt über das Panel bewerben.'
          : '## Bewerbungen geschlossen\nDie Clan-Bewerbung ist vorübergehend deaktiviert. Ihr könnt euch aktuell nicht bewerben.'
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

    return true;
  } catch (error) {
    clearPanelMessage(guildId);
    return false;
  }
}

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName !== 'setup-clan-panel' && interaction.commandName !== 'config-clan') return;

  if (!AUTHORIZED_USER_IDS.includes(interaction.user.id)) {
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

    return interaction.reply({
      content: 'Das Clan-Bewerbungs-Panel wurde gesendet.',
      flags: MessageFlags.Ephemeral
    });
  }

  const subcommand = interaction.options.getSubcommand();

  if (subcommand === 'set-clan') {
    const clan = interaction.options.getString('clan');

    setCurrentClan(guildId, clan);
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
    const updated = await updatePanel(guildId);

    return interaction.reply({
      content: `Der Beitrittspreis ist jetzt **${formatPrice(price)}**.` + (updated ? ' Das Panel wurde aktualisiert.' : ''),
      flags: MessageFlags.Ephemeral
    });
  }

  if (subcommand === 'toggle') {
    const config = getConfig(guildId);
    const option = interaction.options.getBoolean('aktiv');
    const enabled = option == null ? config.applications_enabled !== 1 : option;

    setApplicationsEnabled(guildId, enabled);
    await updatePanel(guildId);

    await interaction.reply({
      content: `Die Clan-Bewerbung ist jetzt **${enabled ? 'aktiviert' : 'deaktiviert'}**.`,
      flags: MessageFlags.Ephemeral
    });

    return interaction.channel.send({
      components: [buildInfoPanel(enabled)],
      flags: MessageFlags.IsComponentsV2
    });
  }
});

client.login(process.env.DISCORD_BOT_TOKEN);
