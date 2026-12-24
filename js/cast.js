// 分享螢幕（電腦）：投影端用瀏覽器的螢幕分享，影像用 WebRTC 直接傳到放映端。
// Firebase 只負責交換連線資訊（offer／answer／ICE），影像不經過 Firebase。
//
// 房間裡的資料：
//   cast = { id, state: 'live' | 'paused', at }
//   rtc/{id}/req = 放映端要求連線的編號 n（放映端重新整理也能重連）
//   rtc/{id}/{n}/offer、answer、pc/*（投影端的 ICE）、sc/*（放映端的 ICE）

const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const key = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const plain = o => JSON.parse(JSON.stringify(o));

export const canShareScreen = () => !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

/** 投影端：送出畫面 */
export class CastSender {
  constructor(room, { onEnd } = {}) {
    this.room = room;
    this.onEnd = onEnd;
  }

  /** stream：已經準備好的畫面（安卓 App 用）；不給就請瀏覽器分享螢幕 */
  async start(stream) {
    this.stream = stream || await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30, max: 30 } },
      audio: true
    });
    const v = this.stream.getVideoTracks()[0];
    if (v) {
      v.contentHint = 'detail'; // 文字、投影片以清楚為主
      v.addEventListener('ended', () => this.onEnd && this.onEnd());
    }
    this.id = key();
    this.n = null;
    await this.room.update({ cast: { id: this.id, state: 'live', at: Date.now() }, rtc: null });
    this.room.onDisconnectRemove('cast');
    this.room.onDisconnectRemove('rtc');
  }

  /** 每次房間狀態更新時呼叫 */
  handle(st) {
    if (!this.stream) return;
    const r = st.rtc && st.rtc[this.id];
    if (!r) return;
    if (r.req && r.req !== this.n) this.#connect(r.req);
    const c = r[this.n];
    if (!c || !this.pc) return;
    if (c.answer && !this.answered) {
      this.answered = true;
      this.pc.setRemoteDescription(c.answer).then(() => this.#flush()).catch(() => {});
    }
    for (const [k, cand] of Object.entries(c.sc || {})) {
      if (!this.seen.has(k)) { this.seen.add(k); this.pending.push(cand); }
    }
    this.#flush();
  }

  async #connect(n) {
    if (this.pc) this.pc.close();
    this.n = n;
    this.answered = false;
    this.seen = new Set();
    this.pending = [];
    const pc = this.pc = new RTCPeerConnection({ iceServers: ICE });
    for (const t of this.stream.getTracks()) pc.addTrack(t, this.stream);
    for (const s of pc.getSenders()) {
      if (s.track && s.track.kind === 'video') {
        const p = s.getParameters();
        p.degradationPreference = 'maintain-resolution';
        if (!p.encodings || !p.encodings.length) p.encodings = [{}];
        p.encodings[0].maxBitrate = 4000000;
        s.setParameters(p).catch(() => {});
      }
    }
    pc.onicecandidate = e => {
      if (e.candidate && this.pc === pc) this.room.update({ [`rtc/${this.id}/${n}/pc/${key()}`]: plain(e.candidate.toJSON()) });
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (this.pc === pc) this.room.update({ [`rtc/${this.id}/${n}/offer`]: { type: offer.type, sdp: offer.sdp } });
  }

  #flush() {
    if (!this.pc || !this.pc.remoteDescription) return;
    while (this.pending.length) this.pc.addIceCandidate(this.pending.shift()).catch(() => {});
  }

  get live() { return !!this.stream; }

  stop() {
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    if (this.pc) this.pc.close();
    this.pc = null;
    this.stream = null;
    this.room.update({ cast: null, rtc: null });
  }
}

/** 放映端：接收畫面 */
export class CastReceiver {
  constructor(room, video, { onNeedSound } = {}) {
    this.room = room;
    this.video = video;
    this.onNeedSound = onNeedSound;
  }

  handle(st) {
    const cast = st.cast;
    if (!cast) { this.stop(); return; }
    if (cast.id !== this.id) {
      this.stop();
      this.id = cast.id;
      this.#request();
    }
    const c = st.rtc && st.rtc[this.id] && st.rtc[this.id][this.n];
    if (!c) return;
    if (c.offer && !this.pc) this.#answer(c.offer);
    for (const [k, cand] of Object.entries(c.pc || {})) {
      if (!this.seen.has(k)) { this.seen.add(k); this.pending.push(cand); }
    }
    this.#flush();
  }

  #request() {
    this.n = key();
    this.seen = new Set();
    this.pending = [];
    this.room.update({ [`rtc/${this.id}/req`]: this.n });
  }

  async #answer(offer) {
    const id = this.id, n = this.n;
    const pc = this.pc = new RTCPeerConnection({ iceServers: ICE });
    pc.ontrack = e => {
      if (this.video.srcObject !== e.streams[0]) this.video.srcObject = e.streams[0];
      this.#play();
    };
    pc.onicecandidate = e => {
      if (e.candidate && this.pc === pc) this.room.update({ [`rtc/${id}/${n}/sc/${key()}`]: plain(e.candidate.toJSON()) });
    };
    pc.onconnectionstatechange = () => {
      // 斷掉了就重新要求連線
      if (this.pc === pc && (pc.connectionState === 'failed' || pc.connectionState === 'disconnected')) {
        clearTimeout(this.retry);
        this.retry = setTimeout(() => {
          if (this.pc !== pc || pc.connectionState === 'connected') return;
          pc.close();
          this.pc = null;
          this.#request();
        }, pc.connectionState === 'failed' ? 0 : 4000);
      }
    };
    await pc.setRemoteDescription(offer);
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(ans);
    if (this.pc === pc) this.room.update({ [`rtc/${id}/${n}/answer`]: { type: ans.type, sdp: ans.sdp } });
    this.#flush();
  }

  #flush() {
    if (!this.pc || !this.pc.remoteDescription) return;
    while (this.pending.length) this.pc.addIceCandidate(this.pending.shift()).catch(() => {});
  }

  #play() {
    const v = this.video;
    v.muted = false;
    v.play().catch(() => {
      // 瀏覽器不允許自動播放聲音：先靜音播放，等使用者點一下再開聲音
      v.muted = true;
      v.play().catch(() => {});
      if (this.onNeedSound) this.onNeedSound();
    });
  }

  stop() {
    clearTimeout(this.retry);
    if (this.pc) this.pc.close();
    this.pc = null;
    this.id = null;
    this.video.srcObject = null;
  }
}

/** 把影片現在的畫面變成一張 JPG 檔，用來「截圖寫筆記」 */
export async function snapshotFile(video) {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || !h) throw new Error('畫面還沒出來');
  const k = Math.min(1, 1920 / w);
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
  const d = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  return new File([blob], `螢幕截圖_${hm}.jpg`, { type: 'image/jpeg' });
}
