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


client.login(process.env.DISCORD_BOT_TOKEN);
