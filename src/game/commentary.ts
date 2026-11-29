import type { CardType, TeamId } from './types';

type CommentaryPriority = 'LOW' | 'MEDIUM' | 'HIGH';

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

class CommentaryEngine {
  private enabled = true;
  private globalMuted = false;
  private selectedVoice: SpeechSynthesisVoice | null = null;
  private lastSpokenAt = 0;
  private lastCategoryAt: Record<string, number> = {};
  private currentPriority: CommentaryPriority = 'LOW';
  private lastLine: string | null = null;
  private onLineChange?: (line: string | null) => void;
  private clearBannerTimer: ReturnType<typeof setTimeout> | null = null;

  public setLineListener(cb: (line: string | null) => void): void {
    this.onLineChange = cb;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setGlobalMuted(muted: boolean): void {
    this.globalMuted = muted;
    if (muted) this.stop();
  }

  public toggleEnabled(): boolean {
    this.enabled = !this.enabled;
    if (!this.enabled) {
      this.stop();
    }
    return this.enabled;
  }

  public setEnabled(val: boolean): void {
    this.enabled = val;
    if (!val) this.stop();
  }

  public getLastLine(): string | null {
    return this.lastLine;
  }

  public unlock(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    this.resolveSpanishVoice();
    window.speechSynthesis.onvoiceschanged = () => {
      this.resolveSpanishVoice();
    };
  }

  private resolveSpanishVoice(): void {
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices || voices.length === 0) return;
      const esPreferred =
        voices.find((v) => /^es[-_](ES|MX|AR|CO)/i.test(v.lang)) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('es'));
      if (esPreferred) {
        this.selectedVoice = esPreferred;
      }
    } catch {
      // Ignore browser voice enumeration issues
    }
  }

  public stop(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    this.setCurrentLine(null);
  }

  private setCurrentLine(line: string | null): void {
    this.lastLine = line;
    this.onLineChange?.(line);
    if (this.clearBannerTimer) {
      clearTimeout(this.clearBannerTimer);
      this.clearBannerTimer = null;
    }
    if (line) {
      this.clearBannerTimer = setTimeout(() => {
        this.lastLine = null;
        this.onLineChange?.(null);
      }, 4200);
    }
  }

  private speak(
    text: string,
    category: string,
    priority: CommentaryPriority,
    cooldownMs = 2600,
    rate = 1.08,
    pitch = 1.04,
  ): void {
    const now = Date.now();
    const catLast = this.lastCategoryAt[category] || 0;
    if (priority !== 'HIGH' && now - catLast < cooldownMs) return;

    this.lastCategoryAt[category] = now;
    this.setCurrentLine(text);

    if (!this.enabled || this.globalMuted) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    try {
      const synth = window.speechSynthesis;
      if (synth.speaking) {
        if (priority === 'HIGH' || (priority === 'MEDIUM' && this.currentPriority === 'LOW')) {
          synth.cancel();
        } else if (now - this.lastSpokenAt < 2200) {
          return;
        }
      }

      if (!this.selectedVoice) this.resolveSpanishVoice();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = this.selectedVoice?.lang || 'es-ES';
      if (this.selectedVoice) utter.voice = this.selectedVoice;
      utter.rate = rate;
      utter.pitch = pitch;
      utter.volume = 0.92;

      this.currentPriority = priority;
      this.lastSpokenAt = now;
      utter.onend = () => {
        this.currentPriority = 'LOW';
      };
      synth.speak(utter);
    } catch {
      // Ignore synthesis errors in headless environments
    }
  }

  public announceKickoff(homeName: string, awayName: string): void {
    const lines = [
      `¡Arranca el partido! ${homeName} frente a ${awayName}. ¡Rueda el balón!`,
      `¡Pita el árbitro! Comienza el espectáculo entre ${homeName} y ${awayName}.`,
    ];
    this.speak(pick(lines), 'kickoff', 'MEDIUM', 5000, 1.06, 1.05);
  }

  public announceGoal(
    team: TeamId,
    scorerName: string | null,
    scorerNumber: number | null,
    homeScore: number,
    awayScore: number,
    homeName = 'Equipo Azul',
    awayName = 'Equipo Rojo',
  ): void {
    const teamLabel = team === 'HOME' ? homeName : awayName;
    const who = scorerName
      ? `${scorerName}${scorerNumber ? `, dorsal ${scorerNumber}` : ''}`
      : scorerNumber
        ? `el dorsal ${scorerNumber}`
        : `el atacante de ${teamLabel}`;
    const lines = [
      `¡Gooool de ${teamLabel}! ¡Qué definición de ${who}! El marcador queda ${homeScore} a ${awayScore}.`,
      `¡Golazo! ¡La manda al fondo de la red ${who} para ${teamLabel}! ${homeScore} a ${awayScore}.`,
      `¡Goool! ¡Estalla el estadio con el tanto de ${who}! Suma ${teamLabel} y el partido va ${homeScore} a ${awayScore}.`,
    ];
    this.speak(pick(lines), 'goal', 'HIGH', 800, 1.16, 1.18);
  }

  public announceFoulAndCard(
    foulingTeam: TeamId,
    playerNumber: number,
    playerName: string | undefined,
    card: CardType,
    isPenalty: boolean,
    fromBehind: boolean,
    hasInjury: boolean,
  ): void {
    const teamLabel = foulingTeam === 'HOME' ? 'el equipo Azul' : 'el equipo Rojo';
    const who = playerName ? `${playerName}` : `el dorsal ${playerNumber}`;

    if (card === 'RED') {
      const text = isPenalty
        ? `¡Penalti y tarjeta roja! ¡Expulsado ${who} de ${teamLabel} por esa entrada dentro del área!`
        : `¡Doble amarilla y tarjeta roja! El árbitro expulsa a ${who} de ${teamLabel}.`;
      this.speak(text, 'card', 'HIGH', 1000, 1.12, 1.12);
      return;
    }

    if (isPenalty) {
      const extra = card === 'YELLOW' ? ` Además ve la amarilla ${who}.` : '';
      this.speak(
        `¡Falta dentro del área! ¡El árbitro señala penalti claro!${extra}`,
        'foul',
        'HIGH',
        1200,
        1.14,
        1.14,
      );
      return;
    }

    if (card === 'YELLOW') {
      const reasonText = fromBehind ? ' por una dura entrada por detrás' : '';
      const injText = hasInjury ? ' Ojo, el jugador rival queda dolorido sobre el césped.' : '';
      this.speak(
        `¡Tarjeta amarilla para ${who} de ${teamLabel}${reasonText}!${injText}`,
        'card',
        'MEDIUM',
        2000,
        1.08,
        1.06,
      );
      return;
    }

    if (hasInjury) {
      this.speak(
        `¡Falta dura de ${who}! Atención que el futbolista afectado se duele tras el choque.`,
        'foul',
        'MEDIUM',
        2200,
        1.06,
        1.02,
      );
      return;
    }

    const lines = [
      `Falta señalada por el colegiado sobre ${teamLabel}. Tiro libre peligroso.`,
      `¡Silbato del árbitro! Entrada a destiempo de ${who}, habrá balón parado.`,
    ];
    this.speak(pick(lines), 'foul', 'MEDIUM', 2800, 1.06, 1.02);
  }

  public announceCloseShot(team: TeamId, shooterName?: string): void {
    const who = shooterName ? shooterName : team === 'HOME' ? 'el conjunto Azul' : 'el equipo Rojo';
    const lines = [
      `¡Uyy! ¡Disparo peligrosísimo de ${who} que pasa rozando el poste!`,
      `¡Qué cerca estuvo! Remate potente de ${who} que se marcha por muy poco.`,
      `¡Se salva la portería! Avisa ${who} con un latigazo ajustado.`,
    ];
    this.speak(pick(lines), 'close_shot', 'MEDIUM', 3000, 1.12, 1.1);
  }

  public announcePostHit(shooterName?: string): void {
    const who = shooterName ? ` de ${shooterName}` : '';
    const lines = [
      `¡Al palo! ¡Qué disparo${who} acaba de estrellarse en la madera!`,
      `¡Larguero! ¡El balón rebota en el poste y tiembla la portería!`,
    ];
    this.speak(pick(lines), 'post', 'MEDIUM', 2200, 1.14, 1.12);
  }

  public announceSave(gkName?: string): void {
    const who = gkName ? gkName : 'el guardameta';
    const lines = [
      `¡Paradón espectacular de ${who}! Evita el gol con reflejos felinos.`,
      `¡Qué intervención de ${who}! Despeja el peligro bajo los palos.`,
    ];
    this.speak(pick(lines), 'save', 'MEDIUM', 3400, 1.1, 1.08);
  }

  public announceSubstitution(team: TeamId, incomingName: string, incomingNumber: number, outgoingName: string): void {
    const side = team === 'HOME' ? 'Azul' : 'Rojo';
    this.speak(
      `Cambio táctico en el equipo ${side}: entra ${incomingName} con el ${incomingNumber} en lugar de ${outgoingName}.`,
      'sub',
      'LOW',
      1500,
      1.05,
      1.0,
    );
  }

  public announceSetPiece(kind: 'THROW_IN' | 'CORNER' | 'GOAL_KICK', teamName: string): void {
    if (kind === 'THROW_IN') {
      const lines = [
        `Saque de banda favorable para ${teamName}.`,
        `El balón cruza la línea lateral, reanuda ${teamName} desde la banda.`,
      ];
      this.speak(pick(lines), 'setpiece', 'LOW', 3200, 1.05, 1.02);
      return;
    }
    if (kind === 'CORNER') {
      const lines = [
        `¡Saque de esquina para ${teamName}! Sube el equipo al remate.`,
        `¡Córner peligroso! Gran oportunidad a balón parado para ${teamName}.`,
      ];
      this.speak(pick(lines), 'setpiece', 'MEDIUM', 2400, 1.1, 1.08);
      return;
    }
    this.speak(`Saque de puerta para ${teamName}.`, 'setpiece', 'LOW', 3600, 1.04, 1.0);
  }

  public announceFullTime(homeScore: number, awayScore: number, homeName = 'Equipo Azul', awayName = 'Equipo Rojo'): void {
    const result =
      homeScore === awayScore
        ? `Empate final ${homeScore} a ${awayScore} entre ${homeName} y ${awayName}.`
        : homeScore > awayScore
          ? `¡Final del encuentro! Victoria para ${homeName} por ${homeScore} a ${awayScore}.`
          : `¡Final del partido! Se impone ${awayName} por ${awayScore} a ${homeScore}.`;
    this.speak(result, 'fulltime', 'HIGH', 1000, 1.06, 1.04);
  }
}

export const commentaryEngine = new CommentaryEngine();
