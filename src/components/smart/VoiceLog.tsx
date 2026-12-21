import { motion, AnimatePresence } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface VoiceRecording {
  id: string;
  timestamp: string;
  title: string;
  notes: string;
  audioData: string; // base64 opus
  duration: number; // seconds
}

const VOICE_STORAGE_KEY = 'omni_voice_recordings';

export default function VoiceLog() {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';

  const [recordings, setRecordings] = useState<VoiceRecording[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [currentTitle, setCurrentTitle] = useState('');
  const [currentNotes, setCurrentNotes] = useState('');
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const animationRef = useRef<number>(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pausedChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VOICE_STORAGE_KEY);
      if (saved) setRecordings(JSON.parse(saved));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    localStorage.setItem(VOICE_STORAGE_KEY, JSON.stringify(recordings));
  }, [recordings]);

  const drawWaveform = useCallback(() => {
    if (!analyserRef.current || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const analyser = analyserRef.current;
    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
      animationRef.current = requestAnimationFrame(draw);
      analyser.getByteTimeDomainData(dataArray);

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      ctx.lineWidth = 2;
      ctx.strokeStyle = isRecording && !isPaused ? 'rgb(239, 68, 68)' : 'rgb(107, 114, 128)';
      ctx.beginPath();

      const sliceWidth = w / bufferLength;
      let x = 0;
      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * h) / 2;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        x += sliceWidth;
      }
      ctx.lineTo(w, h / 2);
      ctx.stroke();
    };
    draw();
  }, [isRecording, isPaused]);

  useEffect(() => {
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const audioContext = new AudioContext();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      audioContextRef.current = audioContext;
      analyserRef.current = analyser;

      // Use opus for small file size
      let mimeType = 'audio/webm;codecs=opus';
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = 'audio/ogg;codecs=opus';
      }
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = 'audio/webm';
      }

      const mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];
      pausedChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        audioContext.close();
      };

      mediaRecorder.start(100); // collect in 100ms chunks for waveform
      setIsRecording(true);
      setIsPaused(false);
      setRecordingTime(0);
      setCurrentTitle('');
      setCurrentNotes('');
      setShowSaveForm(true);

      timerRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1);
      }, 1000);

      drawWaveform();
    } catch {
      alert(t('voice.not_supported'));
    }
  };

  const pauseRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.pause();
      setIsPaused(true);
      if (timerRef.current) clearInterval(timerRef.current);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    }
  };

  const resumeRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
      mediaRecorderRef.current.resume();
      setIsPaused(false);
      timerRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1);
      }, 1000);
      drawWaveform();
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    setIsPaused(false);
    if (timerRef.current) clearInterval(timerRef.current);
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    setShowSaveForm(true);
  };

  const saveRecording = () => {
    if (chunksRef.current.length === 0) return;

    const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string).split(',')[1];
      const recording: VoiceRecording = {
        id: Date.now().toString(),
        timestamp: new Date().toISOString(),
        title: currentTitle || `Recording ${new Date().toLocaleString()}`,
        notes: currentNotes,
        audioData: base64,
        duration: recordingTime,
      };
      setRecordings((prev) => [recording, ...prev]);
      setShowSaveForm(false);
      setCurrentTitle('');
      setCurrentNotes('');
      chunksRef.current = [];
      setRecordingTime(0);
    };
    reader.readAsDataURL(blob);
  };

  const discardRecording = () => {
    setShowSaveForm(false);
    chunksRef.current = [];
    setRecordingTime(0);
    setCurrentTitle('');
    setCurrentNotes('');
  };

  const playRecording = (recording: VoiceRecording) => {
    if (playingId === recording.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }

    const byteString = atob(recording.audioData);
    const ab = new ArrayBuffer(byteString.length);
    const ia = new Uint8Array(ab);
    for (let i = 0; i < byteString.length; i++) ia[i] = byteString.charCodeAt(i);
    const blob = new Blob([ab], { type: 'audio/webm' });
    const url = URL.createObjectURL(blob);

    if (audioRef.current) audioRef.current.pause();
    const audio = new Audio(url);
    audioRef.current = audio;
    setPlayingId(recording.id);

    audio.onended = () => {
      setPlayingId(null);
      URL.revokeObjectURL(url);
    };
    audio.play();
  };

  const deleteRecording = (id: string) => {
    setRecordings((prev) => prev.filter((r) => r.id !== id));
  };

  const formatDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6" dir={isRTL ? 'rtl' : 'ltr'}>
      {/* Recorder Section */}
      <div className="bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-800 rounded-2xl p-8 shadow-sm border border-gray-200 dark:border-gray-700 text-center">
        {/* Waveform Canvas */}
        <div className="mb-4 bg-white dark:bg-gray-800 rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700">
          <canvas
            ref={canvasRef}
            width={600}
            height={120}
            className="w-full h-24"
          />
        </div>

        {/* Timer */}
        <div className="text-4xl font-mono text-gray-800 dark:text-gray-200 mb-4">
          {formatDuration(recordingTime)}
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center gap-4">
          {!isRecording ? (
            <button
              onClick={startRecording}
              className="w-16 h-16 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center transition-all hover:scale-105 shadow-lg"
            >
              <i className="fas fa-circle text-2xl"></i>
            </button>
          ) : (
            <>
              {isPaused ? (
                <button
                  onClick={resumeRecording}
                  className="w-14 h-14 rounded-full bg-green-500 hover:bg-green-600 text-white flex items-center justify-center transition-all"
                >
                  <i className="fas fa-play text-xl"></i>
                </button>
              ) : (
                <button
                  onClick={pauseRecording}
                  className="w-14 h-14 rounded-full bg-yellow-500 hover:bg-yellow-600 text-white flex items-center justify-center transition-all"
                >
                  <i className="fas fa-pause text-xl"></i>
                </button>
              )}
              <button
                onClick={stopRecording}
                className="w-16 h-16 rounded-full bg-gray-800 dark:bg-gray-600 hover:bg-gray-700 text-white flex items-center justify-center transition-all shadow-lg"
              >
                <i className="fas fa-stop text-2xl"></i>
              </button>
            </>
          )}
        </div>

        <p className="text-sm text-gray-500 mt-4">
          {isRecording
            ? isPaused
              ? t('voice.paused')
              : t('voice.recording_active')
            : t('voice.tap_to_record')}
        </p>
      </div>

      {/* Save Form */}
      <AnimatePresence>
        {showSaveForm && !isRecording && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="bg-white dark:bg-gray-900 rounded-xl p-6 shadow-sm border border-gray-200 dark:border-gray-800"
          >
            <h3 className="font-medium mb-4 flex items-center gap-2 text-gray-800 dark:text-gray-200">
              <i className="fas fa-save text-gray-500"></i>
              {t('voice.save_recording')}
            </h3>
            <div className="space-y-3">
              <input
                type="text"
                value={currentTitle}
                onChange={(e) => setCurrentTitle(e.target.value)}
                placeholder={t('voice.recording_title')}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
              />
              <textarea
                value={currentNotes}
                onChange={(e) => setCurrentNotes(e.target.value)}
                placeholder={t('voice.recording_notes')}
                rows={3}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 resize-none"
              />
              <div className="flex gap-3">
                <button
                  onClick={discardRecording}
                  className="px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-100 dark:hover:bg-gray-800 transition"
                >
                  {t('common.delete')}
                </button>
                <button
                  onClick={saveRecording}
                  className="flex-1 px-4 py-2 bg-gray-800 dark:bg-gray-700 text-white rounded-lg text-sm hover:bg-gray-700 dark:hover:bg-gray-600 transition"
                >
                  <i className="fas fa-save mr-2"></i>
                  {t('common.save')}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Recordings List */}
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-200 dark:border-gray-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800">
          <h3 className="font-medium flex items-center gap-2 text-gray-800 dark:text-gray-200">
            <i className="fas fa-list text-gray-500"></i>
            {t('voice.history')}
            <span className="text-xs text-gray-400 font-normal ml-2">
              ({recordings.length})
            </span>
          </h3>
        </div>
        <div className="divide-y divide-gray-100 dark:divide-gray-800 max-h-[600px] overflow-y-auto">
          {recordings.length === 0 ? (
            <div className="px-6 py-12 text-center text-gray-500">
              <i className="fas fa-microphone-alt text-5xl mb-3 opacity-30"></i>
              <p>{t('voice.no_recordings')}</p>
            </div>
          ) : (
            recordings.map((rec) => (
              <motion.div
                key={rec.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="px-6 py-4 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition"
              >
                <div className="flex items-start gap-3">
                  <button
                    onClick={() => playRecording(rec)}
                    className={`mt-0.5 w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition ${
                      playingId === rec.id
                        ? 'bg-red-100 text-red-600 dark:bg-red-900/30'
                        : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 hover:bg-gray-200'
                    }`}
                  >
                    <i className={`fas ${playingId === rec.id ? 'fa-pause' : 'fa-play'} text-xs`}></i>
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium text-sm text-gray-800 dark:text-gray-200 truncate">
                        {rec.title}
                      </span>
                      <span className="text-xs px-2 py-0.5 bg-gray-100 dark:bg-gray-800 rounded-full text-gray-500 flex-shrink-0">
                        {formatDuration(rec.duration)}
                      </span>
                    </div>
                    <div className="text-xs text-gray-400 flex items-center gap-1">
                      <i className="far fa-clock"></i>
                      {new Date(rec.timestamp).toLocaleString()}
                    </div>
                    {rec.notes && (
                      <p className="text-xs text-gray-500 mt-1 truncate">{rec.notes}</p>
                    )}
                  </div>
                  <button
                    onClick={() => deleteRecording(rec.id)}
                    className="p-1.5 text-gray-400 hover:text-red-500 transition flex-shrink-0"
                  >
                    <i className="fas fa-trash-alt text-xs"></i>
                  </button>
                </div>
              </motion.div>
            ))
          )}
        </div>
      </div>

      {/* Tip Card */}
      <div className="bg-gradient-to-r from-blue-50 to-purple-50 dark:from-blue-950/30 dark:to-purple-950/30 rounded-xl p-4 border border-blue-200 dark:border-blue-800">
        <div className="flex gap-3">
          <i className="fas fa-lightbulb text-blue-500 text-lg mt-0.5"></i>
          <div>
            <h4 className="font-medium text-sm text-gray-800 dark:text-gray-200">
              {t('voice.guide_title')}
            </h4>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
              {t('voice.guide_text')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
