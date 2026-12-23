require('dotenv').config();

const {
    REST,
    Routes,
    SlashCommandBuilder
} = require('discord.js');

const CLANS = ['yayk main', 'yayk0', 'yayk1', 'yayk2', 'yayk3', 'yayk4', 'yayk5', 'TRADE'];

const commands = [
    new SlashCommandBuilder()
        .setName('verify')
        .setDescription('Verknüpfe deinen Minecraft-Account mit deinem Discord-Account'),
    new SlashCommandBuilder()
        .setName('unverify')
        .setDescription('Trenne die Verknüpfung zwischen deinem Minecraft- und Discord-Account')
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
