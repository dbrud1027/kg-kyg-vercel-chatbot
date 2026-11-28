/**
 * 효과음 (브라우저에서 바로 합성 — 소리 파일 없음)
 * - pop:   첫 화면에서 개미가 '뿅!' 나타날 때 '뽁!'
 * - click: 보내기 버튼을 눌렀을 때 '톡'
 * - sent:  내 말풍선이 올라갈 때 '뿅' (위로 올라가는 소리)
 * - reply: 개미의 답변이 나오기 시작할 때 '띠링' (두 음 차임)
 *
 * 참고: 브라우저는 사용자가 페이지를 한 번도 누르지 않았을 때 소리를 막을 수 있어요.
 * 그럴 땐 조용히 넘어갑니다.
 */

type Note = { freq: number; endFreq?: number; start: number; dur: number; type?: OscillatorType; gain?: number };

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx ??= new Ctor();
    // 브라우저가 잠가 둔 소리를 깨워 봄 (사용자가 누른 적이 없으면 실패할 수 있음)
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

function play(notes: Note[]) {
  const ac = audio();
  if (!ac) return;
  const now = ac.currentTime;
  for (const n of notes) {
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = n.type ?? "sine";
    const t0 = now + n.start;
    osc.frequency.setValueAtTime(n.freq, t0);
    if (n.endFreq) osc.frequency.exponentialRampToValueAtTime(n.endFreq, t0 + n.dur);
    // 딸깍거림 없이 부드럽게 켜졌다 꺼지도록
    const peak = n.gain ?? 0.12;
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + n.dur);
    osc.connect(amp).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + n.dur + 0.02);
  }
}

export const sfx = {
  /** 개미 등장 '뽁!' — 짧게 튀어 오르는 물방울 소리 + 작은 반짝임 */
  pop: () =>
    play([
      { freq: 280, endFreq: 1150, start: 0, dur: 0.09, type: "sine", gain: 0.2 },
      { freq: 1760, endFreq: 2350, start: 0.07, dur: 0.08, type: "sine", gain: 0.06 },
    ]),
  /** 보내기 버튼 '톡' */
  click: () => play([{ freq: 1400, endFreq: 900, start: 0, dur: 0.05, type: "triangle", gain: 0.08 }]),
  /** 내 말풍선 '뿅' */
  sent: () => play([{ freq: 520, endFreq: 1040, start: 0, dur: 0.14, type: "sine", gain: 0.1 }]),
  /** 답변 '띠링' */
  reply: () =>
    play([
      { freq: 880, start: 0, dur: 0.22, type: "sine", gain: 0.1 },
      { freq: 1318.5, start: 0.11, dur: 0.32, type: "sine", gain: 0.09 },
    ]),
};
