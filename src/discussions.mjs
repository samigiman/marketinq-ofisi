import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const AZ_CHAR_MAP = {
  ə: 'e', Ə: 'e',
  ı: 'i', I: 'i', İ: 'i',
  ö: 'o', Ö: 'o',
  ü: 'u', Ü: 'u',
  ş: 's', Ş: 's',
  ç: 'c', Ç: 'c',
  ğ: 'g', Ğ: 'g',
};

const TOPIC_RULES = [
  {
    pattern: /\b(tiktok|smm|kontent|video|reels|instagram|post|story|caption|trend|ugc)\b/,
    ids: ['tiktok-prod', 'smm', 'smmcopy', 'strateg', 'video', 'motion'],
    depts: ['content'],
  },
  {
    pattern: /\b(seo|google|meta|reklam|data|analiz|roas|roi|kpi|trafik|ppc|cro|pixel|crm|email|satis|konversiya|ecom|e-ticaret)\b/,
    ids: ['seo', 'analyst', 'crm', 'marketer', 'cmo', 'cro-ecom', 'ai-prompt'],
    depts: ['perf'],
  },
  {
    pattern: /\b(brend|dizayn|konsepsiya|loqo|vizual|banner|ux|ui|landing|maket|stil)\b/,
    ids: ['brand', 'artdir', 'designer', 'uiux', 'brand-legal', 'junior'],
    depts: ['creative', 'lead'],
  },
  {
    pattern: /\b(pr|bohran|krizis|media|bloqer|influenser|reputasiya|serh|huquq|qanun|muqavile)\b/,
    ids: ['crisis-pr', 'pr', 'brand-legal', 'community', 'account'],
    depts: ['content', 'lead'],
  },
  {
    pattern: /\b(ses|audio|musiqi|jingle|radio|podkast|beat)\b/,
    ids: ['composer', 'video', 'motion'],
    depts: ['sound'],
  },
  {
    pattern: /\b(b2b|linkedin|korporativ|strategiya|budce|bazar|reqib|plan|mehsul|qiymet)\b/,
    ids: ['b2b-linkedin', 'marketer', 'cmo', 'pm', 'account'],
    depts: ['lead'],
  },
];

function normalizeAz(str) {
  return String(str || '')
    .replace(/[əƏıIİöÖüÜşŞçÇğĞ]/g, ch => AZ_CHAR_MAP[ch] || ch)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');
}

function slug(s) {
  return normalizeAz(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'muzakire';
}

function stamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function uid() {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function clip(s, n) {
  const str = String(s ?? '');
  return str.length > n ? `${str.slice(0, n)}…` : str;
}

function makeHttpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function makeAbortError(message = 'Müzakirə dayandırıldı') {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function isAbortError(err, run) {
  if (run?.cancelled || run?.ac?.signal?.aborted) return true;
  if (!err) return false;
  return err.name === 'AbortError' || err.code === 'ABORT_ERR';
}

function extractText(result) {
  if (typeof result === 'string') return result.trim();
  return String(result?.text ?? result?.output ?? '').trim();
}

function fallbackBuildSystem(agent) {
  const p = agent?.persona || {};
  return [
    `Sən ${agent.name}san — Ulduz Marketinq ofisində ${agent.role} işləyirsən.`,
    p.vibe ? `Xarakterin: ${p.vibe}.` : '',
    Array.isArray(agent.skills) && agent.skills.length
      ? `Bacarıqların: ${agent.skills.join(', ')}.`
      : '',
    'Həmişə Azərbaycan dilində, peşəkar, konkret və komanda yoldaşlarına hörmətlə cavab ver.',
  ].filter(Boolean).join('\n');
}

function formatTranscript(messages, maxChars = 3200) {
  if (!Array.isArray(messages) || messages.length === 0) return '';
  const lines = messages.map(m => `[Raund ${m.round}] **${m.name} (${m.role}):** ${m.text}`);
  let joined = lines.join('\n');
  if (joined.length > maxChars) {
    joined = `…(əvvəlki fikirlər qısaldıldı)\n${joined.slice(-maxChars)}`;
  }
  return joined;
}

function mockTurnText(agent, topic, round, priorMessages) {
  const skill = agent?.skills?.[0] || agent?.role || 'marketinq';
  if (round === 1 && priorMessages.length === 0) {
    return `«${topic}» üzrə ${skill} baxışından əvvəlcə hədəf seqmenti və əsas KPI-ı dəqiqləşdirək. Komandadan konkret kanal təklifləri gözləyirəm.`;
  }
  const lastSpeaker = priorMessages[priorMessages.length - 1];
  const ref = lastSpeaker ? `${lastSpeaker.name}ın fikrinə əlavə olaraq` : 'Davam edərək';
  return `${ref}, ${skill} tərəfdən 2 həftəlik pilot A/B testlə nəticəni ölçüb miqyaslandırmağı təklif edirəm.`;
}

function mockProposalMarkdown(discussion, moderator) {
  const names = discussion.participantDetails?.map(p => p.name).join(', ') || discussion.moderatorId;
  return [
    `# Komanda Təklifi: ${discussion.topic}`,
    '',
    `## Problem`,
    `«${discussion.topic}» üzrə${discussion.goal ? ` (${discussion.goal})` : ''} vahid kanal planı və ölçmə çərçivəsi qurulmalıdır.`,
    '',
    `## Müzakirə Xülasəsi`,
    `- İştirakçılar (${names}) auditoriya, kreativ və performans testlərini uzlaşdırdılar.`,
    '',
    `## Təklif Edilən Plan`,
    `1. Həftə 1: Brif, mesaj və KPI təsdiqi (${moderator?.name || 'Moderator'}).`,
    `2. Həftə 2–3: Pilot A/B testlər və optimizasiya.`,
    '',
    `## Risklər`,
    `- Mesaj parçalanması və UTM natamamlığı — öncədən yoxlama ilə azaldılır.`,
    '',
    `Növbəti addım: İcraçı agentlərə ilk həftə tapşırıqlarını təyin edin.`,
  ].join('\n');
}

function mockConsultAnswer(fromAgent, toAgent, question) {
  const skill = toAgent?.skills?.[0] || toAgent?.role || 'marketinq';
  return [
    `${fromAgent.name}, yaxşı sualdır. ${toAgent.role} təcrübəmə və ${skill} yanaşmasına görə «${clip(question, 100)}» məsələsində 3 konkret tövsiyəm var:`,
    '',
    `1. Əvvəlcə əsas auditoriya niyyətini və ölçüləcək nəticəni (${skill} metrikasını) sabitləyin.`,
    '2. İki paralel variant hazırlayıb kiçik həcmdə test edin, yalnız data təsdiqləyən variantı genişləndirin.',
    '3. İcra zamanı brend tonu və müştəri sürtünmə nöqtələrini öncədən yoxlayın.',
  ].join('\n');
}

function formatLearningNotesContext(dashboard) {
  if (!dashboard || typeof dashboard !== 'object') return '';
  const parts = [];
  if (Array.isArray(dashboard.skills) && dashboard.skills.length) {
    const skillNames = dashboard.skills
      .slice(0, 5)
      .map(s => (typeof s === 'string' ? s : `${s.name}${s.description ? `: ${s.description}` : ''}`))
      .filter(Boolean);
    if (skillNames.length) parts.push(`Öyrənilmiş bacarıqlar:\n- ${skillNames.join('\n- ')}`);
  }
  if (Array.isArray(dashboard.notes) && dashboard.notes.length) {
    const noteSnippets = dashboard.notes
      .slice(-3)
      .map(n => (typeof n === 'string' ? clip(n, 220) : `${n.title || n.path || 'Qeyd'}: ${clip(n.content || n.preview || '', 220)}`))
      .filter(Boolean);
    if (noteSnippets.length) parts.push(`Kompüterdəki iş qeydləri:\n- ${noteSnippets.join('\n- ')}`);
  }
  return parts.join('\n\n');
}

/**
 * Çox-agentli komanda müzakirələri və 1-ə-1 konsultasiya icraçısını yaradır.
 */
export function createDiscussionRunner({
  store,
  roster,
  learning,
  memory,
  providers,
  research,
  outDir = path.join(process.cwd(), 'outputs'),
  emit = () => {},
  buildSystemPrompt,
} = {}) {
  const activeRuns = new Map();
  const localDiscussions = new Map();

  function getActiveAgents() {
    const list = roster?.listActive?.();
    return Array.isArray(list) ? list : [];
  }

  function selectParticipants(topic, explicitIds = []) {
    const active = getActiveAgents();
    if (active.length === 0) return [];

    const byId = new Map(active.map(a => [a.id, a]));
    const normTopic = normalizeAz(topic);
    const topicTokens = new Set(normTopic.split(/[^a-z0-9]+/).filter(t => t.length >= 2));

    const scoreAgent = agent => {
      let score = 0;
      for (const rule of TOPIC_RULES) {
        if (!rule.pattern.test(normTopic)) continue;
        const idRank = rule.ids.indexOf(agent.id);
        if (idRank >= 0) score += 20 - idRank * 2;
        if (rule.depts.includes(agent.dept)) score += 6;
      }

      const bag = normalizeAz([
        agent.role,
        agent.dept,
        ...(Array.isArray(agent.skills) ? agent.skills : []),
        ...(Array.isArray(agent.tasks) ? agent.tasks : []),
      ].join(' '));

      for (const tok of topicTokens) {
        if (bag.includes(tok)) score += 4;
      }
      return score;
    };

    const moderator = byId.get('cmo')
      || active.find(a => a.dept === 'lead')
      || active[0];

    const selected = [];
    const seen = new Set();
    const pushUnique = id => {
      if (!id || seen.has(id) || !byId.has(id)) return;
      seen.add(id);
      selected.push(id);
    };

    if (Array.isArray(explicitIds) && explicitIds.length > 0) {
      const validExplicit = [];
      for (const rawId of explicitIds) {
        const clean = String(rawId || '').trim();
        if (clean && byId.has(clean) && !validExplicit.includes(clean)) {
          validExplicit.push(clean);
        }
      }
      if (validExplicit.length > 0) {
        const modInExplicit = validExplicit.find(id => id === 'cmo')
          || validExplicit.find(id => byId.get(id)?.dept === 'lead');
        if (modInExplicit) {
          pushUnique(modInExplicit);
        }
        for (const id of validExplicit) {
          if (selected.length >= 5) break;
          pushUnique(id);
        }
        if (selected.length >= 3 || active.length <= selected.length) {
          return selected.slice(0, 5);
        }
      }
    }

    if (moderator) pushUnique(moderator.id);

    const ranked = active
      .filter(a => !seen.has(a.id))
      .map(a => ({ agent: a, score: scoreAgent(a) }))
      .sort((a, b) => b.score - a.score);

    const targetCount = Math.min(active.length, 4);
    for (const entry of ranked) {
      if (selected.length >= targetCount) break;
      if (entry.score > 0) {
        pushUnique(entry.agent.id);
      }
    }

    // Mövzuda açar söz uyğunluğu azdırsa, şöbələrarası balanslı heyət tamamlayırıq
    if (selected.length < Math.min(3, active.length)) {
      const fallbackOrder = ['marketer', 'smm', 'seo', 'artdir', 'analyst', 'copy'];
      for (const id of fallbackOrder) {
        if (selected.length >= Math.min(4, active.length)) break;
        pushUnique(id);
      }
      for (const entry of ranked) {
        if (selected.length >= Math.min(4, active.length)) break;
        pushUnique(entry.agent.id);
      }
    }

    return selected.slice(0, 5);
  }

  async function saveDiscussionRecord(discussion) {
    discussion.updatedAt = Date.now();
    localDiscussions.set(discussion.id, discussion);
    if (typeof store?.saveDiscussion === 'function') {
      await Promise.resolve(store.saveDiscussion(discussion)).catch(() => {});
    }
  }

  async function findDiscussion(discussionId) {
    const active = activeRuns.get(discussionId);
    if (active?.discussion) return active.discussion;
    if (typeof store?.getDiscussion === 'function') {
      const found = await Promise.resolve(store.getDiscussion(discussionId)).catch(() => null);
      if (found) return found;
    }
    return localDiscussions.get(discussionId) || null;
  }

  async function recordAgentUsage(workspaceId, agentId, kind, refId, result) {
    if (typeof store?.recordUsage !== 'function' || !result || typeof result !== 'object') return;
    const usage = result.usage || {};
    try {
      await store.recordUsage({
        workspaceId,
        agentId,
        kind,
        refId,
        model: result.model || usage.model || '',
        provider: result.provider || '',
        inputTokens: usage.inputTokens ?? usage.input_tokens ?? 0,
        outputTokens: usage.outputTokens ?? usage.output_tokens ?? 0,
        costUsd: usage.costUsd ?? usage.cost_usd ?? 0,
      });
    } catch {
      // İstifadə statistikası yazılmasa da müzakirə davam edir
    }
  }

  async function saveAgentNote(agentId, relPath, content) {
    if (typeof learning?.writeNote === 'function') {
      await Promise.resolve(learning.writeNote(agentId, relPath, content)).catch(() => {});
      return;
    }
    if (typeof learning?.saveNote === 'function') {
      await Promise.resolve(learning.saveNote(agentId, relPath, content)).catch(() => {});
      return;
    }
    if (typeof learning?.addNote === 'function') {
      await Promise.resolve(learning.addNote(agentId, { path: relPath, content })).catch(() => {});
      return;
    }
    if (typeof learning?.ensureAgentComputer === 'function') {
      const agent = roster?.getAnyAgent?.(agentId) || { id: agentId };
      const comp = await Promise.resolve(learning.ensureAgentComputer(agent)).catch(() => null);
      if (comp?.dir) {
        const abs = path.join(comp.dir, relPath);
        await mkdir(path.dirname(abs), { recursive: true }).catch(() => {});
        await writeFile(abs, content, 'utf8').catch(() => {});
      }
    }
  }

  async function gatherDiscussionContext({ workspaceId, topic, goal, participants, includeResearch, signal }) {
    const sections = [];

    if (includeResearch && typeof research?.fetchPublicResearch === 'function') {
      try {
        // fetchPublicResearch(topic, urls, signal, opts) → { sources, textSummary }
        const resData = await research.fetchPublicResearch(topic, [], signal, { workspaceId });
        const text = typeof resData === 'string'
          ? resData.trim()
          : String(resData?.textSummary || resData?.summary || resData?.text || '').trim();
        if (text) {
          sections.push(`İctimai bazar araşdırması:\n${clip(text, 1200)}`);
        }
      } catch {
        // Araşdırma alınmasa da müzakirə davam edir
      }
    }

    if (typeof memory?.recentShared === 'function') {
      try {
        const shared = await memory.recentShared(4, workspaceId);
        if (Array.isArray(shared) && shared.length) {
          const lines = shared.map(s => `- ${s.agentId ? `[${s.agentId}] ` : ''}${clip(s.text, 180)}`);
          sections.push(`Komandanın ortaq yaddaşından:\n${lines.join('\n')}`);
        }
      } catch {}
    }

    if (typeof learning?.getAgentDashboard === 'function') {
      const noteBits = [];
      for (const id of participants.slice(0, 4)) {
        try {
          const dash = await learning.getAgentDashboard(id);
          const firstNote = Array.isArray(dash?.notes) ? dash.notes[dash.notes.length - 1] : null;
          if (firstNote) {
            const snippet = typeof firstNote === 'string'
              ? clip(firstNote, 150)
              : clip(firstNote.content || firstNote.preview || firstNote.title || '', 150);
            if (snippet) noteBits.push(`- [${id}] ${snippet}`);
          }
        } catch {}
      }
      if (noteBits.length) {
        sections.push(`Agent qeydlərindən:\n${noteBits.join('\n')}`);
      }
    }

    return sections.join('\n\n');
  }

  async function runDebate(discussion, run) {
    const wsId = discussion.workspaceId;
    const topic = discussion.topic;
    const goal = discussion.goal;
    const participants = discussion.participants;
    const moderatorId = participants[0];

    try {
      if (run.cancelled || run.ac.signal.aborted) throw makeAbortError();

      const contextText = await gatherDiscussionContext({
        workspaceId: wsId,
        topic,
        goal,
        participants,
        includeResearch: discussion.includeResearch,
        signal: run.ac.signal,
      });
      if (contextText) {
        discussion.researchContext = contextText;
        await saveDiscussionRecord(discussion);
      }

      for (let round = 1; round <= discussion.rounds; round++) {
        if (run.cancelled || run.ac.signal.aborted) throw makeAbortError();
        discussion.currentRound = round;

        for (const agentId of participants) {
          if (run.cancelled || run.ac.signal.aborted) throw makeAbortError();

          const agent = roster?.getAgent?.(agentId) || roster?.getAnyAgent?.(agentId);
          if (!agent) continue;

          emit({
            type: 'discussion',
            phase: 'turn-start',
            discussionId: discussion.id,
            round,
            agentId: agent.id,
            agentName: agent.name,
            role: agent.role,
            emoji: agent.emoji,
          });

          const system = typeof buildSystemPrompt === 'function'
            ? await buildSystemPrompt(agent, { workspaceId: wsId, topic, mode: 'discussion' })
            : fallbackBuildSystem(agent);

          if (run.cancelled || run.ac.signal.aborted) throw makeAbortError();

          const transcript = formatTranscript(discussion.messages, 2800);
          const promptLines = [
            `KOMANDA MÜZAKİRƏSİ (Raund ${round}/${discussion.rounds})`,
            `MÖVZU: ${topic}`,
            goal ? `MƏQSƏD: ${goal}` : '',
            agent.id === moderatorId ? 'ROLUN: Moderator və iclas rəhbəri.' : `ROLUN: ${agent.role}.`,
            discussion.researchContext ? `\nKONTEKST:\n${clip(discussion.researchContext, 1400)}` : '',
            transcript ? `\nƏVVƏLKİ ÇIXIŞLAR:\n${transcript}` : '',
            '\nTƏLİM: Öz ixtisasına uyğun olaraq əvvəlki danışanlara reaksiya ver və 2–4 cümləlik konkret, kəskin peşəkar arqument və ya təklif yaz. Boş giriş cümləsi yazma.',
          ].filter(Boolean);

          let lastDeltaAt = 0;
          const result = await providers.run({
            agentId: agent.id,
            model: undefined,
            system,
            prompt: promptLines.join('\n'),
            signal: run.ac.signal,
            onDelta: acc => {
              if (run.cancelled || run.ac.signal.aborted) return;
              const now = Date.now();
              if (now - lastDeltaAt < 120) return;
              lastDeltaAt = now;
              const text = typeof acc === 'string' ? acc : String(acc ?? '');
              emit({
                type: 'discussion',
                phase: 'delta',
                discussionId: discussion.id,
                round,
                agentId: agent.id,
                chars: text.length,
                tail: text.slice(-90),
              });
            },
            mockFn: () => mockTurnText(agent, topic, round, discussion.messages),
          });

          if (run.cancelled || run.ac.signal.aborted) throw makeAbortError();

          const text = extractText(result);
          const message = {
            round,
            agentId: agent.id,
            name: agent.name,
            role: agent.role,
            emoji: agent.emoji || '👤',
            text,
            at: Date.now(),
          };
          discussion.messages.push(message);
          await recordAgentUsage(wsId, agent.id, 'discussion', discussion.id, result);
          await saveDiscussionRecord(discussion);

          emit({
            type: 'discussion',
            phase: 'turn-done',
            discussionId: discussion.id,
            round,
            agentId: agent.id,
            agentName: agent.name,
            message,
          });
        }
      }

      if (run.cancelled || run.ac.signal.aborted) throw makeAbortError();

      // Moderator Komanda Təklifini sintez edir
      const moderator = roster?.getAgent?.(moderatorId) || roster?.getAnyAgent?.(moderatorId) || {
        id: moderatorId,
        name: 'Moderator',
        role: 'Moderator',
        skills: ['Strategiya'],
      };

      emit({
        type: 'discussion',
        phase: 'turn-start',
        discussionId: discussion.id,
        round: discussion.rounds,
        agentId: moderator.id,
        agentName: moderator.name,
        role: moderator.role,
        synthesizing: true,
      });

      const modSystem = typeof buildSystemPrompt === 'function'
        ? await buildSystemPrompt(moderator, { workspaceId: wsId, topic, mode: 'discussion' })
        : fallbackBuildSystem(moderator);

      const synthPrompt = [
        `KOMANDA MÜZAKİRƏSİ YEKUN SİNTEZİ`,
        `MÖVZU: ${topic}`,
        goal ? `MƏQSƏD: ${goal}` : '',
        discussion.researchContext ? `\nARAŞDIRMA VƏ KONTEKST:\n${clip(discussion.researchContext, 1200)}` : '',
        `\nTAM MÜZAKİRƏ PROTOKOLU:\n${formatTranscript(discussion.messages, 4200)}`,
        '',
        'Moderator olaraq bütün fikirləri birləşdirib **Komanda Təklifi** adlı strukturlaşdırılmış Markdown sənədi yaz.',
        'Mütləq bu bölmələri daxil et:',
        '- `## Problem`',
        '- `## Müzakirə Xülasəsi`',
        '- `## Təklif Edilən Plan`',
        '- `## Risklər`',
        '- Sonda `Növbəti addım:` ilə konkret icra cümləsi.',
      ].filter(Boolean).join('\n');

      let lastSynthDelta = 0;
      const synthResult = await providers.run({
        agentId: moderator.id,
        model: undefined,
        system: modSystem,
        prompt: synthPrompt,
        signal: run.ac.signal,
        onDelta: acc => {
          if (run.cancelled || run.ac.signal.aborted) return;
          const now = Date.now();
          if (now - lastSynthDelta < 120) return;
          lastSynthDelta = now;
          const text = typeof acc === 'string' ? acc : String(acc ?? '');
          emit({
            type: 'discussion',
            phase: 'delta',
            discussionId: discussion.id,
            round: discussion.rounds,
            agentId: moderator.id,
            chars: text.length,
            tail: text.slice(-90),
          });
        },
        mockFn: () => mockProposalMarkdown(discussion, moderator),
      });

      if (run.cancelled || run.ac.signal.aborted) throw makeAbortError();

      const proposalMd = extractText(synthResult);
      await recordAgentUsage(wsId, moderator.id, 'discussion-proposal', discussion.id, synthResult);

      const topicSlug = slug(topic);
      const fileName = `${stamp()}_${topicSlug}.md`;
      const proposalFile = path.posix.join('muzakireler', fileName);
      const muzDir = path.join(outDir, 'muzakireler');
      await mkdir(muzDir, { recursive: true });
      await writeFile(path.join(muzDir, fileName), `${proposalMd}\n`, 'utf8');

      // Bütün iştirakçılar üçün öyrənmə, qeyd və ortaq yaddaş yenilənir
      const proposalDistilled = typeof memory?.distill === 'function'
        ? memory.distill(proposalMd, 'muzakire')
        : clip(proposalMd.replace(/[#*_`]/g, ''), 320);

      for (const id of participants) {
        const ownMsgs = discussion.messages.filter(m => m.agentId === id).map(m => m.text).join(' ');
        const trainText = ownMsgs || proposalDistilled;

        await Promise.resolve(
          learning?.trainStep?.(id, { text: trainText, topic, reward: 1, kind: 'discussion' }),
        ).catch(() => {});

        await Promise.resolve(
          learning?.recordActivity?.(id, 'discussion', { topic, discussionId: discussion.id }),
        ).catch(() => {});

        const noteContent = [
          `# Müzakirə Qeydi: ${topic}`,
          '',
          goal ? `**Məqsəd:** ${goal}\n` : '',
          `**Mənim töhfəm:** ${clip(ownMsgs || 'Müzakirədə iştirak etdim.', 400)}`,
          '',
          `**Komanda nəticəsi:** ${proposalDistilled}`,
          '',
          `Mənbə sənəd: \`${proposalFile}\``,
        ].filter(Boolean).join('\n');

        await saveAgentNote(id, `notes/muzakire_${topicSlug}.md`, noteContent);

        if (typeof memory?.remember === 'function') {
          await Promise.resolve(
            memory.remember(
              id,
              `«${topic}» komanda müzakirəsində iştirak etdim. Ortaq qərar: ${proposalDistilled}`,
              'muzakire',
              {
                shared: id === moderatorId,
                workspaceId: wsId,
                sourceFile: proposalFile,
              },
            ),
          ).catch(() => {});
        }
      }

      discussion.status = 'done';
      discussion.proposal = proposalMd;
      discussion.proposalFile = proposalFile;
      discussion.finishedAt = Date.now();
      await saveDiscussionRecord(discussion);

      emit({
        type: 'discussion',
        phase: 'done',
        discussionId: discussion.id,
        discussion,
        file: proposalFile,
      });
    } catch (err) {
      if (isAbortError(err, run)) {
        if (!run.cancelEmitted) {
          run.cancelEmitted = true;
          discussion.status = 'cancelled';
          discussion.finishedAt = Date.now();
          await saveDiscussionRecord(discussion);
          emit({
            type: 'discussion',
            phase: 'cancelled',
            discussionId: discussion.id,
            discussion,
          });
        }
      } else {
        discussion.status = 'error';
        discussion.error = err?.message || 'Müzakirə zamanı xəta baş verdi';
        discussion.finishedAt = Date.now();
        await saveDiscussionRecord(discussion);
        emit({
          type: 'discussion',
          phase: 'error',
          discussionId: discussion.id,
          error: discussion.error,
          discussion,
        });
      }
    } finally {
      activeRuns.delete(discussion.id);
    }
  }

  async function start({
    workspaceId = 'default',
    topic,
    goal = '',
    participantIds = [],
    rounds = 2,
    includeResearch = true,
  } = {}) {
    const cleanTopic = String(topic || '').trim();
    if (!cleanTopic) {
      throw makeHttpError('Müzakirə mövzusu tələb olunur', 400);
    }

    const totalRounds = Math.min(3, Math.max(1, Number.parseInt(rounds, 10) || 2));
    const participants = selectParticipants(cleanTopic, participantIds);
    if (participants.length === 0) {
      throw makeHttpError('Müzakirə üçün aktiv işçi tapılmadı', 400);
    }

    const participantDetails = participants.map(id => {
      const ag = roster?.getAgent?.(id);
      return ag
        ? { id: ag.id, name: ag.name, role: ag.role, emoji: ag.emoji || '👤', dept: ag.dept }
        : { id, name: id, role: '', emoji: '👤', dept: 'content' };
    });

    const discussion = {
      id: `disc_${uid()}`,
      workspaceId: String(workspaceId || 'default').trim() || 'default',
      topic: cleanTopic,
      goal: String(goal || '').trim(),
      participants,
      participantDetails,
      moderatorId: participants[0],
      rounds: totalRounds,
      includeResearch: Boolean(includeResearch),
      status: 'running',
      currentRound: 1,
      messages: [],
      researchContext: '',
      proposal: '',
      proposalFile: null,
      error: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      finishedAt: null,
    };

    const run = {
      id: discussion.id,
      discussion,
      ac: new AbortController(),
      cancelled: false,
      cancelEmitted: false,
    };

    activeRuns.set(discussion.id, run);
    await saveDiscussionRecord(discussion);

    emit({
      type: 'discussion',
      phase: 'start',
      discussionId: discussion.id,
      discussion,
    });

    void runDebate(discussion, run);
    return discussion;
  }

  async function cancel(discussionId) {
    const run = activeRuns.get(discussionId);
    const discussion = run?.discussion || await findDiscussion(discussionId);
    if (!discussion) {
      throw makeHttpError(`Müzakirə tapılmadı: ${discussionId}`, 404);
    }

    if (run) {
      if (run.cancelled) return discussion;
      run.cancelled = true;
      run.cancelEmitted = true;
      run.ac.abort(makeAbortError());
    }

    if (discussion.status === 'running' || run) {
      discussion.status = 'cancelled';
      discussion.finishedAt = Date.now();
      await saveDiscussionRecord(discussion);
      emit({
        type: 'discussion',
        phase: 'cancelled',
        discussionId: discussion.id,
        discussion,
      });
    }

    return discussion;
  }

  async function consult({
    workspaceId = 'default',
    fromAgentId,
    toAgentId,
    question,
  } = {}) {
    const cleanQuestion = String(question || '').trim();
    if (!cleanQuestion) {
      throw makeHttpError('Konsultasiya sualı tələb olunur', 400);
    }

    const fromAgent = roster?.getAgent?.(fromAgentId);
    if (!fromAgent) {
      throw makeHttpError(`Sorğu göndərən aktiv işçi tapılmadı: ${fromAgentId}`, 404);
    }
    const toAgent = roster?.getAgent?.(toAgentId);
    if (!toAgent) {
      throw makeHttpError(`Məsləhət verən aktiv işçi tapılmadı: ${toAgentId}`, 404);
    }

    const wsId = String(workspaceId || 'default').trim() || 'default';

    emit({
      type: 'consult',
      phase: 'start',
      fromAgentId: fromAgent.id,
      toAgentId: toAgent.id,
      fromName: fromAgent.name,
      toName: toAgent.name,
      question: cleanQuestion,
    });

    const [baseSystem, dashboard, recalled] = await Promise.all([
      typeof buildSystemPrompt === 'function'
        ? Promise.resolve(buildSystemPrompt(toAgent, { workspaceId: wsId, topic: cleanQuestion, mode: 'consult' })).catch(() => fallbackBuildSystem(toAgent))
        : Promise.resolve(fallbackBuildSystem(toAgent)),
      typeof learning?.getAgentDashboard === 'function'
        ? Promise.resolve(learning.getAgentDashboard(toAgent.id)).catch(() => null)
        : Promise.resolve(null),
      typeof memory?.recall === 'function'
        ? Promise.resolve(memory.recall(toAgent.id, cleanQuestion, 4, { workspaceId: wsId })).catch(() => [])
        : Promise.resolve([]),
    ]);

    const learningContext = formatLearningNotesContext(dashboard);
    const system = [
      baseSystem,
      learningContext ? `\n${learningContext}` : '',
      Array.isArray(recalled) && recalled.length ? `\nƏlaqəli xatirələr:\n- ${recalled.join('\n- ')}` : '',
    ].filter(Boolean).join('\n');

    const prompt = [
      `1-Ə-1 OFİS KONSULTASİYASI`,
      `Həmkarın ${fromAgent.name} (${fromAgent.role}) sənə bu sualla müraciət edir:`,
      `"${cleanQuestion}"`,
      '',
      `Öz rolun (${toAgent.role}), xarakterin, bacarıqların və kompüterindəki qeydlərin əsasında ona qısa, praktik və tətbiq oluna bilən cavab ver.`,
    ].join('\n');

    const result = await providers.run({
      agentId: toAgent.id,
      model: undefined,
      system,
      prompt,
      mockFn: () => mockConsultAnswer(fromAgent, toAgent, cleanQuestion),
    });

    const answer = extractText(result);
    const usage = (result && typeof result === 'object' && result.usage) ? result.usage : {};

    await recordAgentUsage(wsId, toAgent.id, 'consult', `${fromAgent.id}:${toAgent.id}`, result);

    await Promise.all([
      Promise.resolve(
        learning?.trainStep?.(toAgent.id, {
          text: answer,
          topic: cleanQuestion,
          reward: 1,
          kind: 'consult',
        }),
      ).catch(() => {}),
      Promise.resolve(
        learning?.trainStep?.(fromAgent.id, {
          text: `${cleanQuestion}\n${answer}`,
          topic: cleanQuestion,
          reward: 1,
          kind: 'consult',
        }),
      ).catch(() => {}),
      Promise.resolve(
        learning?.recordActivity?.(toAgent.id, 'consult', {
          withAgentId: fromAgent.id,
          topic: cleanQuestion,
        }),
      ).catch(() => {}),
      Promise.resolve(
        learning?.recordActivity?.(fromAgent.id, 'consult', {
          withAgentId: toAgent.id,
          topic: cleanQuestion,
        }),
      ).catch(() => {}),
    ]);

    if (typeof memory?.remember === 'function') {
      await Promise.all([
        Promise.resolve(
          memory.remember(
            toAgent.id,
            `${fromAgent.name} məndən "${clip(cleanQuestion, 140)}" barədə məsləhət aldı. Tövsiyəm: ${clip(answer, 220)}`,
            'konsultasiya',
            { workspaceId: wsId },
          ),
        ).catch(() => {}),
        Promise.resolve(
          memory.remember(
            fromAgent.id,
            `${toAgent.name} (${toAgent.role}) mənə "${clip(cleanQuestion, 140)}" barədə məsləhət verdi: ${clip(answer, 220)}`,
            'konsultasiya',
            { workspaceId: wsId },
          ),
        ).catch(() => {}),
      ]);
    }

    emit({
      type: 'consult',
      phase: 'done',
      fromAgentId: fromAgent.id,
      toAgentId: toAgent.id,
      fromName: fromAgent.name,
      toName: toAgent.name,
      question: cleanQuestion,
      answer,
      usage,
    });

    return { answer, usage };
  }

  return {
    selectParticipants,
    start,
    cancel,
    consult,
  };
}
