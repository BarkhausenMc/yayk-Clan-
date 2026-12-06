require('dotenv').config();

const {
    REST,
    Routes,
    SlashCommandBuilder
} = require('discord.js');

const commands = [
    new SlashCommandBuilder()
        .setName('setup-clan-bewerbung-panel')
        .setDescription('Erstellt das Clan-Bewerbungs-Panel'),
    new SlashCommandBuilder()
        .setName('toggle-clan-bewerbung')
        .setDescription('Aktiviert oder deaktiviert den Clan-Bewerbungs-Button')
        .addBooleanOption(option =>
            option
                .setName('aktiv')
                .setDescription('true = aktivieren, false = deaktivieren')
                .setRequired(true)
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