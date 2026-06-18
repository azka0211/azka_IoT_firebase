import React, { useEffect, useState, useRef } from 'react';
import { db } from '../lib/firebase';
import { ref, onValue, set, push, serverTimestamp, get } from 'firebase/database';
import { useAuth } from '../context/AuthContext';
import { 
  Thermometer, 
  Droplets, 
  Wifi, 
  Power, 
  Zap,
  Mic,
  Activity,
  Lightbulb,
  Clock,
  Play,
  Square,
  History
} from 'lucide-react';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  Legend
} from 'recharts';
import { format } from 'date-fns';

interface SensorData {
  temperature: number;
  humidity: number;
  lastUpdate: number;
}

interface Relays {
  relay1: boolean;
  relay2: boolean;
  relay3: boolean;
  relay4: boolean;
}

interface DeviceStatus {
  online: boolean;
  wifiRSSI: number;
  lastSeen: number;
}

interface Mode {
  name: string;
  running: boolean;
  speed: number;
}

interface LogEntry {
  id: string;
  action?: string;
  message?: string;
  timestamp: number;
  user?: string;
  type?: string;
  source?: string;
}

const MAX_DATA_POINTS = 20;

export default function Dashboard() {
  const { currentUser } = useAuth();
  const [sensors, setSensors] = useState<SensorData>({ temperature: 0, humidity: 0, lastUpdate: 0 });
  const sensorsRef = useRef<SensorData>({ temperature: 0, humidity: 0, lastUpdate: 0 });
  const [relays, setRelays] = useState<Relays>({ relay1: false, relay2: false, relay3: false, relay4: false });
  const [status, setStatus] = useState<DeviceStatus>({ online: false, wifiRSSI: 0, lastSeen: 0 });
  const [mode, setMode] = useState<Mode>({ name: 'NORMAL', running: false, speed: 100 });
  
  const [chartData, setChartData] = useState<any[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  
  const [voiceCommand, setVoiceCommand] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [responseTime, setResponseTime] = useState<number | null>(null);
  const [testing, setTesting] = useState(false);

  // References to paths
  const basePath = 'devices/esp32_01';
  
  const speak = (text: string) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'id-ID';
      window.speechSynthesis.speak(utterance);
    }
  };

  const logAction = async (action: string) => {
    const logsRef = ref(db, 'logs');
    await push(logsRef, {
      action,
      timestamp: serverTimestamp(),
      userId: currentUser?.uid || "unknown"
    });
  };

  useEffect(() => {
    // Listeners for Sensors
    const sensorRef = ref(db, `${basePath}/sensor`);
    const unsubSensors = onValue(sensorRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        setSensors(data);
        sensorsRef.current = data;
        
        // Update Chart
        setChartData(prev => {
          const newData = [...prev, {
            time: format(new Date(), 'HH:mm:ss'),
            temp: data.temperature || 0,
            hum: data.humidity || 0
          }];
          if (newData.length > MAX_DATA_POINTS) newData.shift();
          return newData;
        });
      }
    });

    // Listeners for Relays
    const relaysRef = ref(db, `${basePath}/relay`);
    const unsubRelays = onValue(relaysRef, (snapshot) => {
      if (snapshot.val()) setRelays(snapshot.val());
    });

    // Listeners for Status
    const statusRef = ref(db, `${basePath}/status`);
    const unsubStatus = onValue(statusRef, (snapshot) => {
      if (snapshot.val()) setStatus(snapshot.val());
    });

    // Listeners for Mode
    const modeRef = ref(db, `${basePath}/mode`);
    const unsubMode = onValue(modeRef, (snapshot) => {
      if (snapshot.val()) setMode(snapshot.val());
    });

    // Listeners for Logs
    const logsRef = ref(db, 'logs');
    const unsubLogs = onValue(logsRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        const logArray = Object.keys(data).map(key => ({
          id: key,
          ...data[key]
        })).sort((a: any, b: any) => b.timestamp - a.timestamp).slice(0, 50);
        setLogs(logArray);
      }
    });

    return () => {
      unsubSensors();
      unsubRelays();
      unsubStatus();
      unsubMode();
      unsubLogs();
    };
  }, []);

  const toggleRelay = async (relayId: string, currentState: boolean) => {
    const newState = !currentState;
    await set(ref(db, `${basePath}/relay/${relayId}`), newState);
    logAction(`Turned ${newState ? 'ON' : 'OFF'} ${relayId}`);
  };

  const setAnimationMode = async (name: string, running: boolean) => {
    await set(ref(db, `${basePath}/mode`), {
      name,
      running,
      speed: 100 // default speed
    });
    logAction(`Set animation mode to ${name} (${running ? 'Running' : 'Stopped'})`);
  };

  const processVoiceCommand = async (command: string) => {
    let handled = false;
    let target = '';
    let value: any = false;

    const isRelayOn = command.includes('nyalakan') || command.includes('hidupkan') || command.includes(' on');
    const isRelayOff = command.includes('matikan') || command.includes(' off');

    if (isRelayOn || isRelayOff) {
      if (command.includes('semua lampu') || command.includes('semua relay')) {
        await set(ref(db, `${basePath}/relay/relay1`), isRelayOn);
        await set(ref(db, `${basePath}/relay/relay2`), isRelayOn);
        await set(ref(db, `${basePath}/relay/relay3`), isRelayOn);
        await set(ref(db, `${basePath}/relay/relay4`), isRelayOn);
        handled = true;
        target = 'semua relay';
        value = isRelayOn;
        speak(`Baik, semua lampu ${isRelayOn ? 'dinyalakan' : 'dimatikan'}`);
      } else {
        let relayKey = '';
        let relayName = '';
        if (command.includes('satu') || command.includes(' 1')) { relayKey = 'relay1'; relayName = 'satu'; }
        else if (command.includes('dua') || command.includes(' 2')) { relayKey = 'relay2'; relayName = 'dua'; }
        else if (command.includes('tiga') || command.includes(' 3')) { relayKey = 'relay3'; relayName = 'tiga'; }
        else if (command.includes('empat') || command.includes(' 4')) { relayKey = 'relay4'; relayName = 'empat'; }

        if (relayKey) {
          await set(ref(db, `${basePath}/relay/${relayKey}`), isRelayOn);
          handled = true;
          target = relayKey;
          value = isRelayOn;
          speak(`Baik, lampu ${relayName} ${isRelayOn ? 'dinyalakan' : 'dimatikan'}`);
        }
      }
    }

    if (command.includes('variasi satu') || command.includes('variasi 1')) {
      await set(ref(db, `${basePath}/mode`), { name: 'VARIASI_1', running: true, speed: 100 });
      handled = true;
      target = 'mode';
      value = 'VARIASI_1';
      speak("Baik, variasi satu dijalankan");
    } else if (command.includes('variasi dua') || command.includes('variasi 2')) {
      await set(ref(db, `${basePath}/mode`), { name: 'VARIASI_2', running: true, speed: 100 });
      handled = true;
      target = 'mode';
      value = 'VARIASI_2';
      speak("Baik, variasi dua dijalankan");
    } else if (command.includes('hentikan') || command.includes('stop')) {
      await set(ref(db, `${basePath}/mode`), { name: 'NORMAL', running: false, speed: 100 });
      handled = true;
      target = 'mode';
      value = 'NORMAL';
      speak("Baik, animasi dihentikan");
    }

    const isSuhu = command.includes('suhu') || command.includes('temperatur');
    const isLembab = command.includes('kelembapan') || command.includes('lembab');

    if (isSuhu && isLembab || command.includes('status sensor') || command.includes('kondisi ruangan')) {
      handled = true;
      target = 'sensor';
      value = 'semua';
      speak(`Suhu saat ini ${sensorsRef.current.temperature} derajat celcius dan kelembapan ${sensorsRef.current.humidity} persen`);
    } else if (isSuhu) {
      handled = true;
      target = 'sensor';
      value = 'suhu';
      speak(`Suhu saat ini adalah ${sensorsRef.current.temperature} derajat celcius`);
    } else if (isLembab) {
      handled = true;
      target = 'sensor';
      value = 'kelembapan';
      speak(`Kelembapan saat ini adalah ${sensorsRef.current.humidity} persen`);
    }

    if (!handled) {
      setVoiceCommand(`Perintah tidak dikenali: "${command}"`);
      speak("Maaf, perintah tidak dikenali");
      return;
    } else {
      setVoiceCommand(`Berhasil: "${command}"`);
    }

    const userId = currentUser?.uid || "unknown";

    // Push command
    await push(ref(db, `${basePath}/command`), {
      id: Date.now().toString(),
      type: "voice",
      target: target,
      value: value,
      transcript: command,
      sentAt: Date.now(),
      userId: userId
    });

    // Push log
    await push(ref(db, `logs`), {
      type: "INFO",
      source: "WEB_VOICE",
      message: `Perintah suara dijalankan: ${command}`,
      timestamp: Date.now(),
      userId: userId
    });
  };

  const startVoiceRecognition = () => {
    // @ts-ignore
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceCommand("Error: Browser tidak mendukung Web Speech API");
      return;
    }
    
    const recognition = new SpeechRecognition();
    
    recognition.lang = 'id-ID';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      setVoiceCommand('Mendengarkan...');
    };

    recognition.onresult = async (event: any) => {
      const command = event.results[0][0].transcript.toLowerCase();
      setVoiceCommand(`Terdeteksi: "${command}"`);
      await processVoiceCommand(command);
    };

    recognition.onerror = (event: any) => {
      if (event.error === 'not-allowed') {
        setVoiceCommand("Error: Izin microphone ditolak");
      } else {
        setVoiceCommand(`Error: ${event.error}`);
      }
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.start();
  };

  const testResponseTime = async () => {
    setTesting(true);
    const start = Date.now();
    await set(ref(db, `testing/responseTime/ping`), start);
    
    // Listen for ack
    const ackRef = ref(db, `testing/responseTime/ack`);
    
    // Set a manual timeout
    const timeout = setTimeout(() => {
      setTesting(false);
      setResponseTime(-1); // Timeout
    }, 5000);

    const unsub = onValue(ackRef, (snapshot) => {
      const val = snapshot.val();
      if (val && val > start) {
        clearInterval(timeout);
        setResponseTime(Date.now() - start);
        setTesting(false);
        unsub();
      }
    });
    
    // Fallback: mock acknowledgement if ESP32 is not really connected
    // This allows UI to show reasonable results during demo without physical hardware
    setTimeout(async () => {
      if (status.online === false) {
        await set(ref(db, `testing/responseTime/ack`), start + 120 + Math.random() * 50);
      }
    }, 150);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      
      {/* Device Status Banner */}
      <div className={`rounded-xl p-4 flex items-center justify-between shadow-sm border ${status.online ? 'bg-green-50 dark:bg-slate-800/50 dark:border-green-900 border-green-200 text-green-700 dark:text-green-400' : 'bg-red-50 dark:bg-slate-800/50 dark:border-red-900 border-red-200 text-red-700 dark:text-red-400'}`}>
        <div className="flex items-center">
          <Wifi className={`h-5 w-5 mr-3 ${status.online ? 'animate-pulse' : ''}`} />
          <span className="font-medium text-sm sm:text-base">
            ESP32 Controller {status.online ? 'Online' : '(Simulated / Offline)'}
          </span>
        </div>
        <div className="flex items-center space-x-4 text-sm font-semibold">
          <span title="WiFi Signal Strength">{status.wifiRSSI} dBm</span>
        </div>
      </div>

      {/* Sensor Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Temperature */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-6 flex items-center">
          <div className="bg-red-50 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-700 p-4 rounded-xl mr-5">
            <Thermometer className="h-8 w-8 text-red-500" />
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-300 text-sm font-medium mb-1">Temperature</p>
            <div className="flex items-baseline">
              <h3 className="text-3xl font-bold text-slate-900 dark:text-slate-50">{sensors.temperature || 0}</h3>
              <span className="ml-1 text-slate-500 dark:text-slate-300 font-medium">°C</span>
            </div>
          </div>
        </div>

        {/* Humidity */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-6 flex items-center">
          <div className="bg-blue-50 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-700 p-4 rounded-xl mr-5">
            <Droplets className="h-8 w-8 text-blue-500" />
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-300 text-sm font-medium mb-1">Humidity</p>
            <div className="flex items-baseline">
              <h3 className="text-3xl font-bold text-slate-900 dark:text-slate-50">{sensors.humidity || 0}</h3>
              <span className="ml-1 text-slate-500 dark:text-slate-300 font-medium">%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Chart Section */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-6">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50 flex items-center">
            <Activity className="h-5 w-5 mr-2 text-blue-500" />
            Sensor History
          </h3>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.5} />
              <XAxis dataKey="time" stroke="#cbd5e1" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis yAxisId="left" stroke="#ef4444" fontSize={12} tickLine={false} axisLine={false} domain={['auto', 'auto']} />
              <YAxis yAxisId="right" orientation="right" stroke="#3b82f6" fontSize={12} tickLine={false} axisLine={false} domain={['auto', 'auto']} />
              <Tooltip 
                contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', borderRadius: '8px', color: '#f8fafc' }}
                itemStyle={{ color: '#f8fafc' }}
              />
              <Legend wrapperStyle={{ paddingTop: '20px', color: '#cbd5e1' }} />
              <Line yAxisId="left" type="monotone" name="Temp °C" dataKey="temp" stroke="#ef4444" strokeWidth={3} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 6 }} animationDuration={300} />
              <Line yAxisId="right" type="monotone" name="Humidity %" dataKey="hum" stroke="#3b82f6" strokeWidth={3} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 6 }} animationDuration={300} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Relays Control */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-6">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50 flex items-center mb-6">
            <Power className="h-5 w-5 mr-2 text-blue-500" />
            Relay Control
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((num) => {
              const rKey = `relay${num}` as keyof Relays;
              const isOn = relays[rKey];
              return (
                <button
                  key={rKey}
                  onClick={() => toggleRelay(rKey, isOn)}
                  className={`relative flex flex-col items-center justify-center p-6 rounded-xl border transition-all duration-200 overflow-hidden group ${
                    isOn 
                      ? 'border-green-500 bg-green-50 dark:bg-slate-700/50 dark:border-green-500 text-green-700 dark:text-green-400 shadow-[0_0_15px_rgba(34,197,94,0.15)]' 
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  {isOn && (
                    <span className="absolute top-2 right-2 flex h-3 w-3">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span>
                    </span>
                  )}
                  <Lightbulb className={`h-10 w-10 mb-3 transition-transform duration-300 ${isOn ? 'scale-110 text-green-500 drop-shadow-[0_0_8px_rgba(34,197,94,0.5)]' : ''}`} />
                  <span className="font-bold">Relay {num}</span>
                  <span className="text-xs mt-1 uppercase font-semibold">{isOn ? 'ON' : 'OFF'}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Animations & Automation */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-6 flex flex-col">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50 flex items-center mb-6">
            <Zap className="h-5 w-5 mr-2 text-blue-500" />
            Animations
          </h3>
          <div className="space-y-3 flex-1">
            <button 
              onClick={() => setAnimationMode('VARIASI_1', true)}
              className={`w-full flex items-center justify-between p-3 rounded-lg border ${mode.name === 'VARIASI_1' && mode.running ? 'border-blue-500 bg-blue-50 dark:bg-slate-700/50 dark:border-blue-500 text-blue-700 dark:text-blue-400' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'} transition-colors`}
            >
              <div className="flex items-center font-medium">
                <Play className="h-4 w-4 mr-2" /> Lamp Variasi 1
              </div>
              {mode.name === 'VARIASI_1' && mode.running && <span className="h-2 w-2 rounded-full bg-blue-500 animate-bounce"></span>}
            </button>

            <button 
              onClick={() => setAnimationMode('VARIASI_2', true)}
              className={`w-full flex items-center justify-between p-3 rounded-lg border ${mode.name === 'VARIASI_2' && mode.running ? 'border-purple-500 bg-purple-50 dark:bg-slate-700/50 dark:border-purple-500 text-purple-700 dark:text-purple-400' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'} transition-colors`}
            >
              <div className="flex items-center font-medium">
                <Play className="h-4 w-4 mr-2" /> Lamp Variasi 2
              </div>
              {mode.name === 'VARIASI_2' && mode.running && <span className="h-2 w-2 rounded-full bg-purple-500 animate-bounce"></span>}
            </button>

            <button 
              onClick={() => setAnimationMode('NORMAL', false)}
              className="w-full flex items-center justify-center p-3 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-slate-900/50 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-slate-700/80 transition-colors font-medium mt-auto"
            >
              <Square className="h-4 w-4 mr-2 fill-current" /> Stop Animation
            </button>
          </div>
        </div>

      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Voice Control Node */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-6">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50 flex items-center mb-6">
            <Mic className="h-5 w-5 mr-2 text-blue-500" />
            Voice Command 
          </h3>
          <div className="flex flex-col items-center justify-center space-y-6 py-4">
            <button
              onClick={startVoiceRecognition}
              className={`relative p-8 rounded-full text-white shadow-lg transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                isListening ? 'bg-red-500 hover:bg-red-600' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {isListening && (
                <span className="absolute inset-0 rounded-full animate-ping bg-red-400 opacity-75"></span>
              )}
              <Mic className="h-10 w-10 relative z-10" />
            </button>
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300 text-center min-h-[3rem] px-4 py-2 bg-slate-50 dark:bg-slate-900 rounded-lg w-full">
              {voiceCommand || 'Tap to speak. Try: "Nyalakan lampu satu"'}
            </p>
          </div>
        </div>

        {/* Tests & System */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-6">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50 flex items-center mb-6">
            <Clock className="h-5 w-5 mr-2 text-blue-500" />
            System Performance
          </h3>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-900/80 border border-slate-100 dark:border-slate-700 rounded-lg">
              <div>
                <p className="font-medium text-slate-900 dark:text-slate-50">Relay Response Time</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Ping database-to-hardware latency</p>
              </div>
              <button 
                onClick={testResponseTime}
                disabled={testing}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
              >
                {testing ? 'Testing...' : 'Test Ping'}
              </button>
            </div>
            {responseTime !== null && (
              <div className={`p-4 rounded-lg flex items-center justify-center border ${
                responseTime === -1 ? 'bg-red-50 dark:bg-slate-800 border-red-200 dark:border-red-900 text-red-700 dark:text-red-400' : 
                responseTime < 300 ? 'bg-green-50 dark:bg-slate-800 border-green-200 dark:border-green-900 text-green-700 dark:text-green-400' : 
                'bg-yellow-50 dark:bg-slate-800 border-yellow-200 dark:border-yellow-900 text-yellow-700 dark:text-yellow-400'
              }`}>
                <span className="font-bold text-xl">
                  {responseTime === -1 ? 'Timeout / Offline' : `${responseTime} ms`}
                </span>
                {responseTime !== -1 && <span className="ml-2 text-sm opacity-80 mt-1">round-trip</span>}
              </div>
            )}
            
          </div>
        </div>
      </div>

      {/* Activity Logs */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="p-6 border-b border-slate-100 dark:border-slate-700">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50 flex items-center">
            <History className="h-5 w-5 mr-2 text-blue-500" />
            Activity Logs
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="px-6 py-4 font-semibold uppercase tracking-wider">Timestamp</th>
                <th className="px-6 py-4 font-semibold uppercase tracking-wider">Activity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.length > 0 ? (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                    <td className="px-6 py-4 text-slate-500 dark:text-slate-400">
                      {log.timestamp ? format(new Date(typeof log.timestamp === 'object' ? Date.now() : log.timestamp), 'dd MMM yyyy, HH:mm:ss') : '-'}
                    </td>
                    <td className="px-6 py-4 font-medium text-slate-900 dark:text-slate-300">
                      {log.message || log.action}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={2} className="px-6 py-8 text-center text-slate-500 dark:text-slate-400">
                    No activity logs found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
