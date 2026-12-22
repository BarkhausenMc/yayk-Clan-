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

const Database = require('better-sqlite3');
const db = new Database('clan.sqlite');

db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS clan_config (
    guild_id TEXT PRIMARY KEY,
    current_clan TEXT,
    join_price INTEGER NOT NULL DEFAULT 0,
    applications_enabled INTEGER NOT NULL DEFAULT 0
  )
`);

function getConfig(guildId) {
  let config = db.prepare('SELECT * FROM clan_config WHERE guild_id = ?').get(guildId);

  if (!config) {
    db.prepare('INSERT INTO clan_config (guild_id) VALUES (?)').run(guildId);
    config = db.prepare('SELECT * FROM clan_config WHERE guild_id = ?').get(guildId);
  }

  return config;
}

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
        `**Beitrittspreis:** ${config.join_price}\n` +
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
    const config = getConfig(guildId);

    await interaction.channel.send({
      components: [buildClanPanel(config)],
      flags: MessageFlags.IsComponentsV2
    });

    return interaction.reply({
      content: 'Das Clan-Bewerbungs-Panel wurde gesendet.',
      flags: MessageFlags.Ephemeral
    });
  }

  const subcommand = interaction.options.getSubcommand();

  if (subcommand === 'set-clan') {
    const clan = interaction.options.getString('clan');

    getConfig(guildId);
    db.prepare('UPDATE clan_config SET current_clan = ? WHERE guild_id = ?').run(clan, guildId);

    return interaction.reply({
      content: `Der aktuelle Clan ist jetzt **${clan}**.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (subcommand === 'set-price') {
    const price = interaction.options.getInteger('preis');

    getConfig(guildId);
    db.prepare('UPDATE clan_config SET join_price = ? WHERE guild_id = ?').run(price, guildId);

    return interaction.reply({
      content: `Der Beitrittspreis ist jetzt **${price}**.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (subcommand === 'toggle') {
    const config = getConfig(guildId);
    const option = interaction.options.getBoolean('aktiv');
    const enabled = option === null ? config.applications_enabled !== 1 : option;

    db.prepare('UPDATE clan_config SET applications_enabled = ? WHERE guild_id = ?').run(enabled ? 1 : 0, guildId);

    await interaction.reply({
      content: `Die Clan-Bewerbung ist jetzt **${enabled ? 'aktiviert' : 'deaktiviert'}**.`,
      flags: MessageFlags.Ephemeral
    });

    const updatedConfig = getConfig(guildId);

    return interaction.channel.send({
      components: [buildClanPanel(updatedConfig)],
      flags: MessageFlags.IsComponentsV2
    });
  }
});

client.login(process.env.DISCORD_BOT_TOKEN);
