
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

// ==========================================
// BOT READY
// ==========================================

client.once(Events.ClientReady, () => {
  console.log(`Logged in as: ${client.user.tag}`);
});


// ==========================================
// INTERACTION HANDLER
// ==========================================

client.on(Events.InteractionCreate, async interaction => {

  try {

    // ======================================
    // SLASH COMMAND: SETUP PANEL
    // ======================================

    if (interaction.isChatInputCommand()) {

      if (interaction.commandName === 'setup-clan-bewerbung-panel') {

        const authorizedUsers = (process.env.AUTHORIZED_USER_IDS || '')
          .split(',')
          .map(id => id.trim())
          .filter(Boolean);

        if (!authorizedUsers.includes(interaction.user.id)) {
          return interaction.reply({
            content: '❌ Du bist nicht berechtigt, diesen Command auszuführen!',
            flags: MessageFlags.Ephemeral
          });
        }

        const bewerbungsContainer = new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder()
              .setContent(
                '## 🛡️ Clan-Bewerbung\n' +
                'Du möchtest unserem Clan beitreten?\n\n' +
                'Klicke auf den Button **Bewerben**, um deine Bewerbung zu starten.\n\n' +
                '-# Wir freuen uns auf deine Bewerbung!'
              )
          )
          .addSeparatorComponents(
            new SeparatorBuilder()
          )
          .addActionRowComponents(
            new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId('clan_bewerbung_start')
                .setLabel('Bewerben')
                .setEmoji('📝')
                .setStyle(ButtonStyle.Success)
            )
          );

        await interaction.channel.send({
          components: [bewerbungsContainer],
          flags: MessageFlags.IsComponentsV2
        });

        return interaction.reply({
          content: '✅ Das Clan-Bewerbungs-Panel wurde erstellt!',
          flags: MessageFlags.Ephemeral
        });

      }

    }


    // ======================================
    // BUTTON: BEWERBEN
    // ======================================

    if (interaction.isButton()) {

      if (interaction.customId === 'clan_bewerbung_start') {

        const clanSelect = new StringSelectMenuBuilder()
          .setCustomId('bewerbung_clan')
          .setPlaceholder('Wähle deinen gewünschten Clan')
          .setRequired(true)
          .addOptions(
            new StringSelectMenuOptionBuilder()
              .setLabel('Clan 1')
              .setValue('Clan 1')
              .setEmoji('🛡️'),

            new StringSelectMenuOptionBuilder()
              .setLabel('Clan 2')
              .setValue('Clan 2')
              .setEmoji('⚔️'),

            new StringSelectMenuOptionBuilder()
              .setLabel('Clan 3')
              .setValue('Clan 3')
              .setEmoji('🏹')
          );

        const createInput = (id, placeholder, style) => {
          return new TextInputBuilder()
            .setCustomId(id)
            .setPlaceholder(placeholder)
            .setStyle(style)
            .setRequired(true);
        };

        const bewerbungsModal = new ModalBuilder()
          .setCustomId('clan_bewerbung_modal')
          .setTitle('Clan-Bewerbung')

          .addLabelComponents(

            // CLAN AUSWAHL
            new LabelBuilder()
              .setLabel('Für welchen Clan möchtest du dich bewerben?')
              .setStringSelectMenuComponent(clanSelect),

            // NAMEN
            new LabelBuilder()
              .setLabel('Ingame- und Twitch-Name')
              .setTextInputComponent(
                createInput(
                  'bewerbung_namen',
                  'Ingame: Max | Twitch: max123',
                  TextInputStyle.Short
                )
              ),

            // ALTER
            new LabelBuilder()
              .setLabel('Wie alt bist du?')
              .setTextInputComponent(
                createInput(
                  'bewerbung_alter',
                  'Dein Alter',
                  TextInputStyle.Short
                )
              ),

            // VERMÖGEN UND SPIELZEIT
            new LabelBuilder()
              .setLabel('Gesamtvermögen und Gesamtspielzeit')
              .setTextInputComponent(
                createInput(
                  'bewerbung_stats',
                  'Vermögen: ... | Spielzeit: ...',
                  TextInputStyle.Paragraph
                )
              ),

            // ERFAHRUNG UND MOTIVATION
            new LabelBuilder()
              .setLabel('Erfahrung, Persönlichkeit und Motivation')
              .setDescription(
                'Stärken, Schwächen, vorherige Clans, Aktivität und warum genau dieser Clan?'
              )
              .setTextInputComponent(
                createInput(
                  'bewerbung_motivation',
                  'Erzähle uns etwas über dich und deine Erfahrungen ...',
                  TextInputStyle.Paragraph
                )
              )

          );

        return await interaction.showModal(bewerbungsModal);

      }

    }


    // ======================================
    // MODAL SUBMIT: BEWERBUNG
    // ======================================

    if (interaction.isModalSubmit()) {

      if (interaction.customId === 'clan_bewerbung_modal') {

        const clan = interaction.fields
          .getStringSelectValues('bewerbung_clan')[0];

        const namen = interaction.fields
          .getTextInputValue('bewerbung_namen');

        const alter = interaction.fields
          .getTextInputValue('bewerbung_alter');

        const stats = interaction.fields
          .getTextInputValue('bewerbung_stats');

        const motivation = interaction.fields
          .getTextInputValue('bewerbung_motivation');

        console.log('Neue Clan-Bewerbung:');

        console.log({
          user: interaction.user.tag,
          userId: interaction.user.id,
          clan,
          namen,
          alter,
          stats,
          motivation
        });

        return interaction.reply({
          content: '✅ Deine Bewerbung wurde erfolgreich eingereicht!',
          flags: MessageFlags.Ephemeral
        });

      }

    }

  } catch (error) {

    console.error('Interaction Fehler:', error);

    const errorMessage = {
      content: '❌ Es ist ein Fehler aufgetreten. Bitte versuche es erneut.',
      flags: MessageFlags.Ephemeral
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(errorMessage).catch(console.error);
    } else {
      await interaction.reply(errorMessage).catch(console.error);
    }

  }

});


// ==========================================
// LOGIN
// ==========================================

client.login(process.env.DISCORD_BOT_TOKEN);
