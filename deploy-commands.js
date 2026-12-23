
require('dotenv').config();

const {
    REST,
    Routes,
    SlashCommandBuilder
} = require('discord.js');

const CLANS = [
    'yayk main',
    'yayk0',
    'yayk1',
    'yayk2',
    'yayk3',
    'yayk4',
    'yayk5',
    'TRADE'
];

const commands = [
    new SlashCommandBuilder()
        .setName('verify')
        .setDescription('Verknüpfe deinen Minecraft-Account mit Discord'),

    new SlashCommandBuilder()
        .setName('unverify')
        .setDescription('Trenne deine Minecraft-Verknüpfung'),

    new SlashCommandBuilder()
        .setName('setup-clan-bewerbung-panel')
        .setDescription('Erstellt das Clan-Bewerbungspanel'),

    new SlashCommandBuilder()
        .setName('clan-config')
        .setDescription('Ändert die Clan-Bewerbungseinstellungen')

        .addStringOption(option =>
            option
                .setName('clan')
                .setDescription('Welcher Clan soll angezeigt werden?')
                .addChoices(
                    ...CLANS.map(clan => ({
                        name: clan,
                        value: clan
                    }))
                )
                .setRequired(false)
        )

        .addStringOption(option =>
            option
                .setName('preis')
                .setDescription('Neuer Clan-Preis')
                .setRequired(false)
        )

        .addStringOption(option =>
            option
                .setName('bewerbungsphase')
                .setDescription('Wann schließt die Bewerbungsphase?')
                .setRequired(false)
        )

        .addBooleanOption(option =>
            option
                .setName('bewerbungen')
                .setDescription('Sollen Bewerbungen geöffnet sein?')
                .setRequired(false)
        )

].map(command => command.toJSON());

const rest = new REST({ version: '10' })
    .setToken(process.env.DISCORD_BOT_TOKEN);

async function deployCommands() {
    try {
        await rest.put(
            Routes.applicationGuildCommands(
                process.env.CLIENT_ID,
                process.env.GUILD_ID
            ),
            { body: commands }
        );

        console.log('Alle Guild Slash Commands registriert.');
    } catch (error) {
        console.error(error);
    }
}

deployCommands();
