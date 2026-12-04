require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  ChannelType,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags,
  ThumbnailBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ButtonStyle,
  TextDisplayComponent,
  SectionBuilder,
  Sweepers,
  Events,
  PermissionFlagsBits,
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

client.once('clientReady', async () => {
    console.log(`Logged in as: ${client.user.tag}`)
});

client.on(Events.InteractionCreate, async interaction => {

    if (interaction.isChatInputCommand()) {

        if (interaction.commandName === 'setup-clan-bewerbung-panel') {

        const authorizedUsers = process.env.AUTHORIZED_USER_IDS
            .split(',')
            .map(id => id.trim());

        if (!authorizedUsers.includes(interaction.user.id)) {
            return interaction.reply({
            content: 'Du bist nicht berechtigt, diesen Command auszuführen!',
            ephemeral: true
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

    const createInput = (id, placeholder, style) =>
      new TextInputBuilder()
        .setCustomId(id)
        .setPlaceholder(placeholder)
        .setStyle(style)
        .setRequired(true);

    const bewerbungsModal = new ModalBuilder()
      .setCustomId('clan_bewerbung_modal')
      .setTitle('Clan-Bewerbung')

      .addLabelComponents(
        new LabelBuilder()
          .setLabel('Für welchen Clan möchtest du dich bewerben?')
          .setStringSelectMenuComponent(clanSelect),

        new LabelBuilder()
          .setLabel('Ingame- und Twitch-Name')
          .setTextInputComponent(
            createInput(
              'bewerbung_namen',
              'Ingame: Max | Twitch: max123',
              TextInputStyle.Short
            )
          ),

        new LabelBuilder()
          .setLabel('Wie alt bist du?')
          .setTextInputComponent(
            createInput(
              'bewerbung_alter',
              'Dein Alter',
              TextInputStyle.Short
            )
          ),

        new LabelBuilder()
          .setLabel('Gesamtvermögen und Gesamtspielzeit')
          .setTextInputComponent(
            createInput(
              'bewerbung_stats',
              'Vermögen: ... | Spielzeit: ...',
              TextInputStyle.Paragraph
            )
          ),

        new LabelBuilder()
          .setLabel('Erfahrung, Persönlichkeit und Motivation')
          .setDescription('Stärken, Schwächen, vorherige Clans, Aktivität und warum genau dieser Clan?')
          .setTextInputComponent(
            createInput(
              'bewerbung_motivation',
              'Erzähle uns etwas über dich und deine Erfahrungen ...',
              TextInputStyle.Paragraph
            )
          )
      );

    await interaction.showModal(bewerbungsModal);

  }

}


if (interaction.isModalSubmit()) {

  if (interaction.customId === 'clan_bewerbung_modal') {

    const clan = interaction.fields.getStringSelectValues('bewerbung_clan')[0];

    const namen = interaction.fields.getTextInputValue('bewerbung_namen');
    const alter = interaction.fields.getTextInputValue('bewerbung_alter');
    const stats = interaction.fields.getTextInputValue('bewerbung_stats');
    const motivation = interaction.fields.getTextInputValue('bewerbung_motivation');

    console.log({
      user: interaction.user.tag,
      clan,
      namen,
      alter,
      stats,
      motivation
    });

    await interaction.reply({
      content: '✅ Deine Bewerbung wurde erfolgreich eingereicht!',
      ephemeral: true
    });

  }

}


        }
    }

});

client.login(process.env.DISCORD_BOT_TOKEN);