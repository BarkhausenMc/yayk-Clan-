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
        .setName('setup-verify-panel')
        .setDescription('Erstellt das Verify-Panel'),

    new SlashCommandBuilder()
        .setName('setup-clan-system-panel')
        .setDescription('Erstellt das Erklärungs-Panel für Clan Leader'),

    new SlashCommandBuilder()
        .setName('list-verifyed-clan-member')
        .setDescription('Listet alle Clan-Mitglieder und deren Verify-Status'),

    new SlashCommandBuilder()
        .setName('list-voice-stats-clan-member')
        .setDescription('Zeigt die Voice-Stunden dieser Woche für alle Clan-Mitglieder'),

    new SlashCommandBuilder()
        .setName('clan-config')
        .setDescription('Ändert die Clan-Bewerbungseinstellungen')

        .addSubcommand(subcommand =>
            subcommand
                .setName('clan')
                .setDescription('Aktuellen Clan setzen')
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
                        .setRequired(true)
                )
        )

        .addSubcommand(subcommand =>
            subcommand
                .setName('preis')
                .setDescription('Beitrittspreis setzen')
                .addStringOption(option =>
                    option
                        .setName('preis')
                        .setDescription('Neuer Clan-Preis')
                        .setRequired(true)
                )
        )

        .addSubcommand(subcommand =>
            subcommand
                .setName('bewerbungsphase')
                .setDescription('Länge der Bewerbungsphase setzen')
                .addStringOption(option =>
                    option
                        .setName('dauer')
                        .setDescription('Dauer, z. B. 30m, 12h, 3d oder 1w')
                        .setRequired(true)
                )
        )

        .addSubcommand(subcommand =>
            subcommand
                .setName('bewerbungen')
                .setDescription('Bewerbungen öffnen oder schließen')
                .addBooleanOption(option =>
                    option
                        .setName('aktiv')
                        .setDescription('Sollen Bewerbungen geöffnet sein?')
                        .setRequired(true)
                )
        )

        .addSubcommand(subcommand =>
            subcommand
                .setName('blacklist')
                .setDescription('Sperrt einen User für Clan-Bewerbungen')
                .addUserOption(option =>
                    option
                        .setName('user')
                        .setDescription('Wer soll gesperrt werden?')
                        .setRequired(true)
                )
                .addStringOption(option =>
                    option
                        .setName('grund')
                        .setDescription('Grund für die Sperre (optional)')
                        .setRequired(false)
                )
        )

        .addSubcommand(subcommand =>
            subcommand
                .setName('unblacklist')
                .setDescription('Hebt die Sperre für einen User auf')
                .addUserOption(option =>
                    option
                        .setName('user')
                        .setDescription('Wer soll entsperrt werden?')
                        .setRequired(true)
                )
        )

        .addSubcommandGroup(group =>
            group
                .setName('voice')
                .setDescription('Voice-Aktivität konfigurieren')
                .addSubcommand(subcommand =>
                    subcommand
                        .setName('minimum')
                        .setDescription('Mindestanzahl Stunden pro Woche im Clan-Voice-Channel')
                        .addNumberOption(option =>
                            option
                                .setName('stunden')
                                .setDescription('Mindestanzahl Stunden pro Woche')
                                .setRequired(true)
                                .setMinValue(0)
                                .setMaxValue(168)
                        )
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