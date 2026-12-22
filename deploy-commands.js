require('dotenv').config();

const {
    REST,
    Routes,
    SlashCommandBuilder
} = require('discord.js');

const CLANS = ['yayk main', 'yayk0', 'yayk1', 'yayk2', 'yayk3', 'yayk4', 'yayk5', 'TRADE'];

const commands = [

    new SlashCommandBuilder()
        .setName('setup-clan-panel')
        .setDescription('Sendet das Clan-Bewerbungs-Panel in den Chat.'),

    new SlashCommandBuilder()
        .setName('config-clan')
        .setDescription('Konfiguriert die Clan-Bewerbung.')
        .addSubcommand(subcommand =>
            subcommand
                .setName('set-clan')
                .setDescription('Legt den Clan fest, für den man sich bewerben kann.')
                .addStringOption(option =>
                    option
                        .setName('clan')
                        .setDescription('Der aktuelle Clan')
                        .setRequired(true)
                        .addChoices(...CLANS.map(clan => ({ name: clan, value: clan })))
                )
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('set-price')
                .setDescription('Legt den Beitrittspreis fest.')
                .addStringOption(option =>
                    option
                        .setName('preis')
                        .setDescription('Beitrittspreis, z.B. 50, 50m, 2k oder 1b')
                        .setRequired(true)
                )
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('set-duration')
                .setDescription('Legt fest, wie lange die Bewerbungsphase geöffnet bleibt.')
                .addStringOption(option =>
                    option
                        .setName('dauer')
                        .setDescription('Dauer, z.B. 30m, 12h, 3d oder 1w')
                        .setRequired(true)
                )
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('toggle')
                .setDescription('Aktiviert oder deaktiviert die Clan-Bewerbung.')
                .addBooleanOption(option =>
                    option
                        .setName('aktiv')
                        .setDescription('true = aktivieren, false = deaktivieren (leer = umschalten)')
                        .setRequired(false)
                )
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
