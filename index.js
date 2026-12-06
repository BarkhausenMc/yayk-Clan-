require('dotenv').config();

const Database = require('better-sqlite3');

const db = new Database('bewerbungen.db');
db.pragma('journal_mode = WAL');
db.exec('CREATE TABLE IF NOT EXISTS einstellungen (key TEXT PRIMARY KEY, value TEXT)');

db.prepare('INSERT OR IGNORE INTO einstellungen (key, value) VALUES (?, ?)').run('bewerbungen_aktiv', '1');

function istBewerbungAktiv() {
  return db.prepare('SELECT value FROM einstellungen WHERE key = ?').get('bewerbungen_aktiv').value === '1';
}

function setzeBewerbungAktiv(aktiv) {
  db.prepare('UPDATE einstellungen SET value = ? WHERE key = ?').run(aktiv ? '1' : '0', 'bewerbungen_aktiv');
}

function speicherePanelNachricht(channelId, messageId) {
  db.prepare('INSERT INTO einstellungen (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run('panel_channel_id', channelId);
  db.prepare('INSERT INTO einstellungen (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run('panel_message_id', messageId);
}

function holePanelNachricht() {
  const channelId = db.prepare('SELECT value FROM einstellungen WHERE key = ?').get('panel_channel_id')?.value;
  const messageId = db.prepare('SELECT value FROM einstellungen WHERE key = ?').get('panel_message_id')?.value;

  if (!channelId || !messageId) return null;

  return { channelId, messageId };
}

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
const QUESTION_BUTTON_ID = 'clan_frage_start';
const QUESTION_MODAL_ID = 'clan_frage_submit';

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

const CLAN_MEMBER_ROLES = {
  'yayk main (500m + Watchtime (7d))': process.env.CLAN_ROLE_YAYK_MAIN,
  'yayk0 (100m + gute PvP Skills)': process.env.CLAN_ROLE_YAYK0,
  'yayk1 (150m + Watchtime (2d))': process.env.CLAN_ROLE_YAYK1,
  'yayk2 (100m)': process.env.CLAN_ROLE_YAYK2,
  'yayk3 (50m)': process.env.CLAN_ROLE_YAYK3,
  'yayk4 (25m )': process.env.CLAN_ROLE_YAYK4,
  'yayk5': process.env.CLAN_ROLE_YAYK5,
  'TRADE ( 1b + 5b Pfand (gewisser Trust-Faktor))': process.env.CLAN_ROLE_TRADE
};

const bearbeiteteThreads = new Set();

function bauePanelContainer(aktiv = true) {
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
          .setDisabled(!aktiv),
        new ButtonBuilder()
          .setCustomId(QUESTION_BUTTON_ID)
          .setLabel('Clan report/frage')
          .setEmoji('❓')
          .setStyle(ButtonStyle.Secondary)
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
              CLANS.map((clan, index) =>
                new StringSelectMenuOptionBuilder()
                  .setLabel(clan)
                  .setValue(String(index))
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

function baueBewerbungsActionButtons(applicantId, clanIndex) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`bw_annehmen:${applicantId}:${clanIndex}`)
      .setLabel('Bewerbung annehmen')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`bw_ablehnen:${applicantId}:${clanIndex}`)
      .setLabel('Bewerbung ablehnen')
      .setEmoji('❌')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`bw_schliessen:${applicantId}:${clanIndex}`)
      .setLabel('Ticket schließen')
      .setEmoji('🔒')
      .setStyle(ButtonStyle.Secondary)
  );
}

function baueBewerbungsThreadContainer(interaction, clan, clanIndex) {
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
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Entscheidung (nur Leader dieses Clans):'
      )
    )
    .addActionRowComponents(
      baueBewerbungsActionButtons(interaction.user.id, clanIndex)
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

function baueFrageModal() {
  return new ModalBuilder()
    .setCustomId(QUESTION_MODAL_ID)
    .setTitle('Clan report/ frage')
    .addLabelComponents(
      new LabelBuilder()
        .setLabel('Thema')
        .setDescription('Geht es um einen Report oder eine Frage?')
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId('frage_thema')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(100)
            .setPlaceholder('z.B. Report gegen Spieler X / Frage zu Clan-Regeln')
        ),
      new LabelBuilder()
        .setLabel('Dein Anliegen')
        .setDescription('Beschreibe dein Problem oder deine Frage')
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId('frage_text')
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMinLength(10)
            .setMaxLength(4000)
        )
    );
}

async function erstelleFrageThread(interaction, thema, frageText) {
  const thread = await interaction.channel.threads.create({
    name: `❓ ${thema}`.slice(0, 100),
    type: ChannelType.PrivateThread,
    invitable: false
  });

  await thread.members.add(interaction.user.id);

  const leaderRoleIds = [...new Set(Object.values(CLAN_LEADER_ROLES).filter(Boolean))];

  if (leaderRoleIds.length > 0) {
    try {
      await interaction.guild.members.fetch();

      for (const roleId of leaderRoleIds) {
        const role = await interaction.guild.roles.fetch(roleId);

        if (!role) {
          console.warn(`Leader-Rolle mit ID ${roleId} wurde auf dem Server nicht gefunden.`);
          continue;
        }

        for (const [, leader] of role.members) {
          await thread.members.add(leader.id).catch((error) => {
            console.error(`Konnte Leader ${leader.user.tag} nicht zum Frage-Thread hinzufügen:`, error.message);
          });
        }
      }

      console.log(`${leaderRoleIds.length} Leader-Rollen für den Frage-Thread abgearbeitet.`);
    } catch (error) {
      console.error('Fehler beim Hinzufügen der Leader zum Frage-Thread:', error);
    }
  } else {
    console.warn('Keine Leader-Rollen in der .env definiert – Thread enthält nur den Ersteller.');
  }

  await thread.send({
    flags: MessageFlags.IsComponentsV2,
    components: [
      new ContainerBuilder()
        .setAccentColor(0xfee75c)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            '# ❓ Clan-Report / Frage\n' +
            `**Thema:** ${thema}\n` +
            `**Ersteller:** <@${interaction.user.id}>\n` +
            `**Benutzername:** ${interaction.user.tag}\n` +
            `**Benutzer-ID:** ${interaction.user.id}`
          )
        )
        .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            '## Anliegen\n' +
            frageText
          )
        )
        .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
        .addActionRowComponents(
          new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`fr_schliessen:${interaction.user.id}`)
              .setLabel('Ticket schließen')
              .setEmoji('🔒')
              .setStyle(ButtonStyle.Secondary)
          )
        )
    ]
  });

  return thread;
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

async function erstelleBewerbungsThread(interaction, clan, clanIndex) {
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
    components: [baueBewerbungsThreadContainer(interaction, clan, clanIndex)]
  });

  return thread;
}

async function pruefeLeaderBerechtigung(interaction, clan) {
  const member = await interaction.guild.members.fetch(interaction.user.id);
  const leaderRoleId = CLAN_LEADER_ROLES[clan];

  if (!leaderRoleId) {
    return { erlaubt: false, grund: 'Für diesen Clan ist keine Leader-Rolle konfiguriert.' };
  }

  if (!member.roles.cache.has(leaderRoleId)) {
    return { erlaubt: false, grund: 'Nur die Leader dieses Clans können diese Aktion ausführen.' };
  }

  return { erlaubt: true };
}

async function hatModRolle(interaction) {
  const modRoleId = process.env.MOD_ROLE;

  if (!modRoleId) {
    return { erlaubt: false, grund: 'Es ist keine Mod-Rolle in der .env konfiguriert (MOD_ROLE).' };
  }

  const member = await interaction.guild.members.fetch(interaction.user.id);

  if (!member.roles.cache.has(modRoleId)) {
    return { erlaubt: false, grund: 'Du benötigst die Mod-Rolle, um diesen Befehl verwenden zu können.' };
  }

  return { erlaubt: true };
}

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (
      interaction.isChatInputCommand() &&
      interaction.commandName === 'setup-clan-bewerbung-panel'
    ) {
      const modCheck = await hatModRolle(interaction);

      if (!modCheck.erlaubt) {
        await interaction.reply({
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          components: [baueFehlerContainer(modCheck.grund)]
        });
        return;
      }

      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      try {
        const container = bauePanelContainer(istBewerbungAktiv());

        const gesendet = await interaction.channel.send({
          components: [container],
          flags: MessageFlags.IsComponentsV2
        });

        speicherePanelNachricht(interaction.channel.id, gesendet.id);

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
      interaction.isChatInputCommand() &&
      interaction.commandName === 'toggle-clan-bewerbung'
    ) {
      const modCheck = await hatModRolle(interaction);

      if (!modCheck.erlaubt) {
        await interaction.reply({
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          components: [baueFehlerContainer(modCheck.grund)]
        });
        return;
      }

      const aktiv = interaction.options.getBoolean('aktiv', true);

      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      setzeBewerbungAktiv(aktiv);

      const panel = holePanelNachricht();

      if (panel) {
        try {
          const kanal = await interaction.guild.channels.fetch(panel.channelId);
          const nachricht = await kanal.messages.fetch(panel.messageId);

          await nachricht.edit({
            components: [bauePanelContainer(aktiv)],
            flags: MessageFlags.IsComponentsV2
          });
        } catch (error) {
          console.error('Fehler beim Aktualisieren des Panels:', error);

          await interaction.editReply({
            content: '⚠️ Der Zustand wurde gespeichert, aber das Panel konnte nicht aktualisiert werden (Nachricht gelöscht?). Erstelle es mit /setup-clan-bewerbung-panel neu.'
          });
          return;
        }
      }

      await interaction.editReply({
        content: aktiv
          ? '✅ Clan-Bewerbungen sind jetzt **aktiviert** – der Button im Panel ist wieder freigeschaltet.'
          : '🔒 Clan-Bewerbungen sind jetzt **deaktiviert** – der Button im Panel ist ausgegraut.'
      });

      console.log(`Clan-Bewerbungen ${aktiv ? 'aktiviert' : 'deaktiviert'} (von ${interaction.user.tag})`);
      return;
    }

    if (
      interaction.isModalSubmit() &&
      interaction.customId === MODAL_ID
    ) {
      const clanIndex = parseInt(interaction.fields.getStringSelectValues('clan_select')[0], 10);
      const clan = CLANS[clanIndex];

      if (isNaN(clanIndex) || !clan) {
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
        const thread = await erstelleBewerbungsThread(interaction, clan, clanIndex);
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

    if (
      interaction.isButton() &&
      interaction.customId === QUESTION_BUTTON_ID
    ) {
      try {
        await interaction.showModal(baueFrageModal());
      } catch (error) {
        console.error('Fehler beim Öffnen des Frage-Modals:', error);
      }

      return;
    }

        if (
      interaction.isModalSubmit() &&
      interaction.customId === QUESTION_MODAL_ID
    ) {
      const thema = interaction.fields.getTextInputValue('frage_thema');
      const frageText = interaction.fields.getTextInputValue('frage_text');

      console.log(`
${'='.repeat(60)}
❓  NEUER CLAN-REPORT / FRAGE
${'='.repeat(60)}
Zeit:          ${new Date().toLocaleString('de-DE')}
Benutzer:      ${interaction.user.tag}
Benutzer-ID:   ${interaction.user.id}
Thema:         ${thema}
${'='.repeat(60)}
ANLIEGEN:
${frageText}
${'='.repeat(60)}
`);

      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      let threadLink = null;

      try {
        const thread = await erstelleFrageThread(interaction, thema, frageText);
        threadLink = `<#${thread.id}>`;
      } catch (error) {
        console.error('Fehler beim Erstellen des Frage-Threads:', error);
      }

      await interaction.editReply({
        content: threadLink
          ? `✅ Dein Anliegen wurde übermittelt. Dein Thread: ${threadLink}`
          : '✅ Dein Anliegen wurde übermittelt, aber der Thread konnte leider nicht erstellt werden. Ein Team-Mitglied wird sich bei dir melden.'
      });

      return;
    }

    if (
      interaction.isButton() &&
      interaction.customId.startsWith('bw_')
    ) {
      const [aktion, applicantId, clanIndexRaw] = interaction.customId.split(':');
      const clanIndex = parseInt(clanIndexRaw, 10);
      const clan = CLANS[clanIndex];

      if (!clan) {
        await interaction.reply({
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          components: [baueFehlerContainer('Diese Aktion ist ungültig (Clan nicht mehr bekannt).')]
        });
        return;
      }

      const berechtigung = await pruefeLeaderBerechtigung(interaction, clan);

      if (!berechtigung.erlaubt) {
        await interaction.reply({
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          components: [baueFehlerContainer(berechtigung.grund)]
        });
        return;
      }

      if (bearbeiteteThreads.has(interaction.channelId)) {
        await interaction.reply({
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          components: [baueFehlerContainer('Diese Bewerbung wurde bereits bearbeitet.')]
        });
        return;
      }

      if (aktion === 'bw_schliessen') {
        bearbeiteteThreads.add(interaction.channelId);

        await interaction.reply({
          content: '🔒 Dieses Ticket wird geschlossen...',
          flags: MessageFlags.Ephemeral
        });

        await interaction.channel.delete().catch((error) => {
          console.error('Fehler beim Schließen des Tickets:', error);
        });

        return;
      }

      if (aktion === 'bw_annehmen') {
        bearbeiteteThreads.add(interaction.channelId);

        const clanRoleId = CLAN_MEMBER_ROLES[clan];

        if (!clanRoleId) {
          await interaction.reply({
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [baueFehlerContainer('Für diesen Clan ist keine Clan-Rolle in der .env konfiguriert.')]
          });
          return;
        }

        try {
          const applicant = await interaction.guild.members.fetch(applicantId);
          const clanRole = await interaction.guild.roles.fetch(clanRoleId);

          if (!clanRole) {
            await interaction.reply({
              flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
              components: [baueFehlerContainer('Die Clan-Rolle wurde auf dem Server nicht gefunden. Bitte prüfe die .env.')]
            });
            return;
          }

          await applicant.roles.add(clanRole);

          await interaction.channel.setName(`✅ Bewerbung | ${applicant.user.username} | ${clan}`.slice(0, 100)).catch(() => {});

          await interaction.reply({
            content: `✅ **Bewerbung angenommen!** <@${applicantId}> ist ab jetzt Mitglied im Clan **${clan}** und hat die Rolle <@&${clanRoleId}> erhalten.\n` +
                     `-# Aktion von: <@${interaction.user.id}>\n` +
                     `-# Das Ticket wird in wenigen Sekunden geschlossen.`
          });

          console.log(`Bewerbung angenommen: ${applicant.user.tag} → ${clan} (von ${interaction.user.tag})`);

          setTimeout(async () => {
            await interaction.channel.setLocked(true, 'Bewerbung angenommen').catch(() => {});
            await interaction.channel.setArchived(true, 'Bewerbung angenommen').catch((error) => {
              console.error('Fehler beim Archivieren des Tickets:', error);
            });
          }, 5000);
        } catch (error) {
          bearbeiteteThreads.delete(interaction.channelId);
          console.error('Fehler beim Annehmen der Bewerbung:', error);

          await interaction.reply({
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [baueFehlerContainer('Die Rolle konnte nicht vergeben werden. Prüfe, ob der Bot höher als die Clan-Rolle steht und die Berechtigung „Rollen verwalten" hat.')]
          });
        }

        return;
      }
    }

    if (
      interaction.isButton() &&
      interaction.customId.startsWith('fr_schliessen:')
    ) {
      bearbeiteteThreads.add(interaction.channelId);

      await interaction.reply({
        content: '🔒 Dieses Ticket wird geschlossen...',
        flags: MessageFlags.Ephemeral
      });

      await interaction.channel.delete().catch((error) => {
        console.error('Fehler beim Schließen des Frage-Tickets:', error);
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
