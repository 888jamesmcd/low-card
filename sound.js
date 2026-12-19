// sound.js - the noises. They're all made by the browser, so there are no
// sound files. Every sound is a tone or a burst of noise that fades away.

let soundOn = true;
let audio = null;         // the browser's sound maker, created on your first click
let droneVolume = null;
let dread = 0;            // 0 to 1: how frightening things are

// Starts the sound. Browsers only allow this after a click.
function startSound() {
  if (audio || !window.AudioContext) return;
  audio = new AudioContext();

  // A low drone that never stops: two notes slightly out of tune.
  droneVolume = audio.createGain();
  droneVolume.gain.value = 0;
  droneVolume.connect(audio.destination);
  for (const pitch of [41, 43.5]) {
    const note = audio.createOscillator();
    note.type = "sine";
    note.frequency.value = pitch;
    note.connect(droneVolume);
    note.start();
  }
  setDread(dread);
  beatHeart();
}

// Turns the sound on or off.
function toggleSound() {
  soundOn = !soundOn;
  startSound();
  setDread(dread);
  render();
}

// Makes the drone louder and the heartbeat faster as things get worse.
function setDread(amount) {
  dread = amount;
  if (!audio) return;
  const volume = soundOn ? SOUND.drone * (0.4 + 0.6 * dread) : 0;
  droneVolume.gain.setTargetAtTime(volume, audio.currentTime, 1);
}

// A heartbeat that keeps going. It's silent until the vote.
function beatHeart() {
  const isVoting = ["vote", "revote", "reading", "dark"].includes(game.screen);
  if (isVoting) {
    playTone(55, 0.14, SOUND.heart);
    playTone(48, 0.18, SOUND.heart * 0.7, 0.22);
  }
  setTimeout(beatHeart, 1100 - 450 * dread);
}

// Plays one note that fades out.
function playTone(pitch, seconds, volume, delay = 0, endPitch = pitch) {
  if (!audio || !soundOn) return;
  const start = audio.currentTime + delay;
  const note = audio.createOscillator();
  const fade = audio.createGain();
  note.frequency.setValueAtTime(pitch, start);
  note.frequency.exponentialRampToValueAtTime(endPitch, start + seconds);
  fade.gain.setValueAtTime(volume, start);
  fade.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  note.connect(fade).connect(audio.destination);
  note.start(start);
  note.stop(start + seconds);
}

// Plays a burst of hiss. A low tone setting sounds like a thud, a high one
// like paper.
function playNoise(seconds, volume, tone) {
  if (!audio || !soundOn) return;
  const buffer = audio.createBuffer(1, audio.sampleRate * seconds, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length);
  }
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const level = audio.createGain();
  source.buffer = buffer;
  filter.type = "lowpass";
  filter.frequency.value = tone;
  level.gain.value = volume;
  source.connect(filter).connect(level).connect(audio.destination);
  source.start();
}

// The sounds the game asks for by name.
function playSound(name) {
  // Each vote: a soft rustle, with a low note you barely notice under it.
  if (name === "paper") playNoise(0.35, SOUND.reveal, 1400);
  if (name === "vote") playTone(82, 1.1, SOUND.reveal, 0.15, 70);
  if (name === "taken") {
    playNoise(1.8, SOUND.reveal * 5, 220);
    playTone(90, 2.6, SOUND.reveal * 2, 0, 40);
  }
  if (name === "creak") playTone(190, 1.3, SOUND.effects * 0.35, 0, 120);
  if (name === "door") {
    playNoise(1, SOUND.effects * 2.5, 180);
    playTone(60, 1.5, SOUND.effects, 0, 30);
  }
}
