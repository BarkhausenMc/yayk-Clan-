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
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  LabelBuilder
} = require('discord.js');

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

const PANEL_BUTTON_ID = 'clan_bewerbung_start';
const MODAL_ID = 'clan_bewerbung_submit';

const BEWERBUNGS_FRAGEN = [
  'Alter',
  'Gesamtvermögen',
  'Gesamtspielzeit',
  'Stärken und Schwächen',
  'Vorherige Clans (optional)',
  'Etwas über deine Person und deinen Charakter',
  'Aktivität (wie und wie oft du dich einbringst)',
  'Warum genau dieser Clan?'
];

function bauePanelContainer() {
  return new ContainerBuilder()
    .setAccentColor(0x6d4aff)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '# 🛡️ Clan-Bewerbungen\n' +
        'Möchtest du Teil eines unserer Clans werden? Dann bewirb dich jetzt!\n' +
        'Klicke auf den Button unten und fülle das Bewerbungsformular aus. Wir freuen uns auf dich.\n\n' +
        `**Verfügbare Clans:** ${CLANS.join(' • ')}\n\n` +
        '-# **Deine Bewerbung sollte folgende Punkte enthalten:**\n' +
        BEWERBUNGS_FRAGEN.map(frage => `-# > ${frage}`).join('\n')
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(PANEL_BUTTON_ID)
          .setLabel('Für einen Clan bewerben')
          .setEmoji('🛡️')
          .setStyle(ButtonStyle.Primary)
      )
    );
}

function baueBewerbungsModal() {
  return new ModalBuilder()
    .setCustomId(MODAL_ID)
    .setTitle('Clan-Bewerbung')
    .addLabelComponents(
      new LabelBuilder()
        .setLabel('Clan')
        .setDescription('Für welchen Clan möchtest du dich bewerben?')
        .setStringSelectMenuComponent(
          new StringSelectMenuBuilder()
            .setCustomId('clan_select')
            .setPlaceholder('Clan auswählen')
            .addOptions(
              CLANS.map(clan =>
                new StringSelectMenuOptionBuilder()
                  .setLabel(clan)
                  .setValue(clan)
              )
            )
        ),
      new LabelBuilder()
        .setLabel('Ingame-Name')
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId('ingame_name')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(100)
        ),
      new LabelBuilder()
        .setLabel('Twitch-Name')
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId('twitch_name')
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setMaxLength(100)
            .setPlaceholder('Optional – leer lassen, falls nicht vorhanden')
        ),
      new LabelBuilder()
        .setLabel('Deine Bewerbung')
        .setDescription(
          'Alter, Vermögen, Spielzeit, Stärken/Schwächen, über dich, Aktivität, Warum dieser Clan?'
        )
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId('bewerbungstext')
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMinLength(50)
            .setMaxLength(4000)
        )
    );
}

function baueBestaetigungsContainer(clan) {
  return new ContainerBuilder()
    .setAccentColor(0x57f287)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '# ✅ Bewerbung eingegangen\n' +
        `Deine Bewerbung für den Clan **${clan}** wurde erfolgreich übermittelt.\n` +
        'Das Team wird sich deine Bewerbung ansehen und sich in den nächsten Tagen bei dir melden.'
      )
    );
}

function baueFehlerContainer(text) {
  return new ContainerBuilder()
    .setAccentColor(0xed4245)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent('# ❌ Fehler\n' + text)
    );
}

function logBewerbung(interaction, clan) {
  const linie = '='.repeat(60);
  const ingameName = interaction.fields.getTextInputValue('ingame_name');
  const twitchName = interaction.fields.getTextInputValue('twitch_name') || 'Keine Angabe';
  const bewerbungstext = interaction.fields.getTextInputValue('bewerbungstext');

  console.log(`
${linie}
🛡️  NEUE CLAN-BEWERBUNG
${linie}
Zeit:          ${new Date().toLocaleString('de-DE')}
Benutzer:      ${interaction.user.tag}
Benutzer-ID:   ${interaction.user.id}
Clan:          ${clan}
Ingame-Name:   ${ingameName}
Twitch-Name:   ${twitchName}
${linie}
BEWERBUNGSTEXT:
${bewerbungstext}
${linie}
`);
}

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand() && interaction.commandName === 'setup-clan-bewerbung-panel') {
      await interaction.reply({
        flags: MessageFlags.IsComponentsV2,
        components: [bauePanelContainer()]
      });
      return;
    }

    if (interaction.isButton() && interaction.customId === PANEL_BUTTON_ID) {
      await interaction.showModal(baueBewerbungsModal());
      return;
    }

    if (interaction.isModalSubmit() && interaction.customId === MODAL_ID) {
  const clan = interaction.fields.getStringSelectValues('clan_select')[0];

      if (!clan || !CLANS.includes(clan)) {
        await interaction.reply({
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          components: [baueFehlerContainer('Es wurde kein gültiger Clan ausgewählt. Bitte versuche es erneut.')]
        });
        return;
      }

      logBewerbung(interaction, clan);

      await interaction.reply({
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        components: [baueBestaetigungsContainer(clan)]
      });
      return;
    }
  } catch (error) {
    console.error('Fehler bei der Bearbeitung einer Interaktion:', error);

    const fehlerAntwort = {
      flags: MessageFlags.Ephemeral,
      content: '❌ Es ist ein unerwarteter Fehler aufgetreten. Bitte versuche es später erneut.'
    };

    if (interaction.isRepliable()) {
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp(fehlerAntwort);
      } else {
        await interaction.reply(fehlerAntwort);
      }
    }
  }
});



client.login(process.env.DISCORD_BOT_TOKEN);
