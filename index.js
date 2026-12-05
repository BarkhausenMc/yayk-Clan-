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

const PANEL_BUTTON_ID = 'clan_bewerbung_start';
const MODAL_ID = 'clan_bewerbung_submit';
const CLANS = ['yayk main (500m + Watchtime (7d))', 'yayk0 (100m + gute PvP Skills)', 'yayk1 (150m + Watchtime (2d))', 'yayk2 (100m)', 'yayk3 (50m)', 'yayk4 (25m )', 'yayk5', 'TRADE ( 1b + 5b Pfand (gewisser Trust-Faktor))'];
const CLANS_PANEL = ['`yayk main (500m + Watchtime (7d))`', '`yayk0 (100m + gute PvP Skills)`', '`yayk1 (150m + Watchtime (2d))`', '`yayk2 (100m)`', '`yayk3 (50m)`', '`yayk4 (25m )`', '`yayk5`', '`TRADE ( 1b + 5b Pfand (gewisser Trust-Faktor))`'];

const CLAN_LEADER_ROLES = {
  'yayk main (500m + Watchtime (7d))': process.env.LEADER_ROLE_YAYK_MAIN,
  'yayk0 (100m + gute PvP Skills)': process.env.LEADER_ROLE_YAYK0,
  'yayk1 (150m + Watchtime (2d))': process.env.LEADER_ROLE_YAYK1,
  'yayk2 (100m)': process.env.LEADER_ROLE_YAYK2,
  'yayk3 (50m)': process.env.LEADER_ROLE_YAYK3,
  'yayk4 (25m )': process.env.LEADER_ROLE_YAYK4,
  'yayk5': process.env.LEADER_ROLE_YAYK5,
  'TRADE ( 1b + 5b Pfand (gewisser Trust-Faktor))': process.env.LEADER_ROLE_TRADE
};

function bauePanelContainer() {
  return new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '# yayk-Clan-Bewerbungen' 
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '### So funktioniert’s\n' +
        'Klicke auf den **Button** `📨 Bewerbung starten` , wähle deinen **Wunsch-Clan** aus und fülle das **Bewerbungsformular** vollständig aus.'
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# **Verfügbare Clans:**\n' +
        CLANS_PANEL.map(frage => `-# > ${frage}`).join('\n')
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(PANEL_BUTTON_ID)
          .setLabel('Bewerbung starten')
          .setEmoji('📨')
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

function baueBewerbungsThreadContainer(interaction, clan) {
  const ingameName = interaction.fields.getTextInputValue('ingame_name');
  const twitchName = interaction.fields.getTextInputValue('twitch_name') || 'Keine Angabe';
  const bewerbungstext = interaction.fields.getTextInputValue('bewerbungstext');

  return new ContainerBuilder()
    .setAccentColor(0x6d4aff)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '# 🛡️ Neue Clan-Bewerbung\n' +
        `**Clan:** ${clan}\n` +
        `**Bewerber:** <@${interaction.user.id}>\n` +
        `**Benutzername:** ${interaction.user.tag}\n` +
        `**Benutzer-ID:** ${interaction.user.id}\n\n` +
        `**Ingame-Name:** ${ingameName}\n` +
        `**Twitch-Name:** ${twitchName}`
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '## Bewerbungstext\n' +
        bewerbungstext
      )
    );
}

function baueBestaetigungsContainer(clan, threadLink) {
  let content =
    '# ✅ Bewerbung eingegangen\n' +
    `Deine Bewerbung für den Clan **${clan}** wurde erfolgreich übermittelt.\n` +
    'Das Team wird sich deine Bewerbung ansehen und sich in den nächsten Tagen bei dir melden.';

  if (threadLink) {
    content += `\n\n📄 **Dein Bewerbungs-Thread:** ${threadLink}`;
  }

  return new ContainerBuilder()
    .setAccentColor(0x57f287)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(content)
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

async function erstelleBewerbungsThread(interaction, clan) {
  const thread = await interaction.channel.threads.create({
    name: `📨 Bewerbung | ${interaction.user.username} | ${clan}`.slice(0, 100),
    type: ChannelType.PrivateThread,
    invitable: false
  });

  await thread.members.add(interaction.user.id);

  const leaderRoleId = CLAN_LEADER_ROLES[clan];

  if (leaderRoleId) {
    try {
      const leaderRole = await interaction.guild.roles.fetch(leaderRoleId);

      if (leaderRole) {
        await interaction.guild.members.fetch();

        for (const [, leader] of leaderRole.members) {
          await thread.members.add(leader.id).catch((error) => {
            console.error(`Konnte Leader ${leader.user.tag} nicht zum Thread hinzufügen:`, error.message);
          });
        }

        console.log(`${leaderRole.members.size} Leader zum Bewerbungs-Thread hinzugefügt (Rolle: ${leaderRole.name}).`);
      } else {
        console.warn(`Leader-Rolle mit ID ${leaderRoleId} für Clan "${clan}" wurde auf dem Server nicht gefunden.`);
      }
    } catch (error) {
      console.error('Fehler beim Hinzufügen der Leader zum Thread:', error);
    }
  } else {
    console.warn(`Keine Leader-Rolle in der .env für Clan "${clan}" definiert.`);
  }

  await thread.send({
    flags: MessageFlags.IsComponentsV2,
    components: [baueBewerbungsThreadContainer(interaction, clan)]
  });

  return thread;
}


client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (
      interaction.isChatInputCommand() &&
      interaction.commandName === 'setup-clan-bewerbung-panel'
    ) {
      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      try {
        const container = bauePanelContainer();

        await interaction.channel.send({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });

        await interaction.editReply({
          content: '✅ Das Clan-Bewerbungspanel wurde erfolgreich erstellt!'
        });
      } catch (error) {
        console.error('Fehler beim Erstellen des Panels:', error);

        await interaction.editReply({
          content: '❌ Das Bewerbungspanel konnte nicht erstellt werden.'
        }).catch(console.error);
      }

      return;
    }

    if (
      interaction.isButton() &&
      interaction.customId === PANEL_BUTTON_ID
    ) {
      try {

        await interaction.showModal(baueBewerbungsModal());
      } catch (error) {
        console.error('Fehler beim Öffnen des Bewerbungsmodals:', error);

        if (error.status === 503 || error.status === 502) {
          console.error('Discord API ist momentan nicht erreichbar.');
        }
      }

      return;
    }

    if (
      interaction.isModalSubmit() &&
      interaction.customId === MODAL_ID
    ) {
      const clan = interaction.fields.getStringSelectValues('clan_select')[0];

      if (!clan || !CLANS.includes(clan)) {
        await interaction.reply({
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          components: [
            baueFehlerContainer(
              'Es wurde kein gültiger Clan ausgewählt. Bitte versuche es erneut.'
            )
          ]
        });
        return;
      }

      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      logBewerbung(interaction, clan);

      let threadLink = null;

      try {
        const thread = await erstelleBewerbungsThread(interaction, clan);
        threadLink = `<#${thread.id}>`;
      } catch (error) {
        console.error('Fehler beim Erstellen des Bewerbungs-Threads:', error);
      }

      await interaction.editReply({
        content: threadLink
          ? `✅ Deine Bewerbung wurde übermittelt. Dein Bewerbungs-Thread: ${threadLink}`
          : '✅ Deine Bewerbung wurde übermittelt, aber der Bewerbungs-Thread konnte leider nicht erstellt werden. Ein Team-Mitglied wird sich bei dir melden.'
      });

      return;
    }

  } catch (error) {
    console.error('Fehler bei der Bearbeitung einer Interaktion:', error);

    if (interaction.isRepliable()) {
      try {
        const fehlerAntwort = {
          content: '❌ Es ist ein unerwarteter Fehler aufgetreten. Bitte versuche es später erneut.',
          flags: MessageFlags.Ephemeral
        };

        if (interaction.deferred || interaction.replied) {
          await interaction.followUp(fehlerAntwort);
        } else {
          await interaction.reply(fehlerAntwort);
        }
      } catch (replyError) {
        console.error(
          'Auch die Fehlerantwort konnte nicht gesendet werden:',
          replyError
        );
      }
    }
  }
});



client.login(process.env.DISCORD_BOT_TOKEN);
