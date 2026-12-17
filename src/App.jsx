import { useEffect, useMemo, useRef, useState } from "react";
import "./index.css";

const STORAGE_KEY = "guitar-routine-v1";

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

const DEFAULT_ROUTINE = [
  { id: "daily-1", title: "クロマチック練習", enabled: true },
  { id: "daily-2", title: "コードチェンジ練習", enabled: true },
  { id: "daily-3", title: "基礎運指練習", enabled: true },
];

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function readSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const today = new Date();

  const [view, setView] = useState("calendar");
  const [month, setMonth] = useState(
    new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [selectedDate, setSelectedDate] = useState(dateKey(today));

  const [routine, setRoutine] = useState(
    () => readSaved()?.routine ?? DEFAULT_ROUTINE
  );
  const [dailyItems, setDailyItems] = useState(
    () => readSaved()?.dailyItems ?? {}
  );
  const [completed, setCompleted] = useState(
    () => readSaved()?.completed ?? {}
  );
  const [backgroundImage, setBackgroundImage] = useState(
    () => readSaved()?.backgroundImage ?? ""
  );
  const [backgroundOpacity, setBackgroundOpacity] = useState(
    () => readSaved()?.backgroundOpacity ?? 18
  );

  const [backgroundMessage, setBackgroundMessage] = useState("");
  const [backupMessage, setBackupMessage] = useState("");
  const backupInputRef = useRef(null);

  const [cropSource, setCropSource] = useState("");
  const [cropZoom, setCropZoom] = useState(1);
  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);
  const cropCanvasRef = useRef(null);

  const [newTask, setNewTask] = useState("");

  const [bpm, setBpm] = useState(100);
  const [volume, setVolume] = useState(65);
  const [timeSignature, setTimeSignature] = useState(4);
  const [isPlaying, setIsPlaying] = useState(false);
  const [beat, setBeat] = useState(0);
  const [tapTimes, setTapTimes] = useState([]);

  const audioRef = useRef(null);
  const timerRef = useRef(null);
  const beatRef = useRef(0);

  // 練習メニューと達成状況をブラウザ内に保存
  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        routine,
        dailyItems,
        completed,
        backgroundImage,
        backgroundOpacity,
      })
    );
  }, [
    routine,
    dailyItems,
    completed,
    backgroundImage,
    backgroundOpacity,
  ]);

  // 選択した日付に表示する練習メニュー
  const selectedTasks = useMemo(() => {
    const fixedTasks = routine
      .filter((item) => item.enabled)
      .map((item) => ({
        ...item,
        source: "routine",
        key: `routine:${item.id}`,
      }));

    const individualTasks = (dailyItems[selectedDate] ?? []).map(
      (item) => ({
        ...item,
        source: "daily",
        key: `daily:${item.id}`,
      })
    );

    return [...fixedTasks, ...individualTasks];
  }, [routine, dailyItems, selectedDate]);

  const doneCount = selectedTasks.filter(
    (task) => completed[`${selectedDate}|${task.key}`]
  ).length;

  const progress = selectedTasks.length
    ? Math.round((doneCount / selectedTasks.length) * 100)
    : 0;

  function toggleTask(task) {
    const key = `${selectedDate}|${task.key}`;

    setCompleted((old) => ({
      ...old,
      [key]: !old[key],
    }));
  }

  // 個別タスクを確認してから削除
  function deleteDailyTask(task) {
    const confirmed = window.confirm(
      `「${task.title}」を削除してもよろしいですか？`
    );

    if (!confirmed) return;

    setDailyItems((old) => ({
      ...old,
      [selectedDate]: (old[selectedDate] ?? []).filter(
        (item) => item.id !== task.id
      ),
    }));

    setCompleted((old) => {
      const next = { ...old };
      delete next[`${selectedDate}|daily:${task.id}`];
      return next;
    });
  }

  // 毎日のメニューを確認してから削除
  function deleteRoutineTask(item) {
    const confirmed = window.confirm(
      `「${item.title}」を削除してもよろしいですか？`
    );

    if (!confirmed) return;

    setRoutine((old) =>
      old.filter((current) => current.id !== item.id)
    );
  }

  function addDailyTask(event) {
    event.preventDefault();

    const title = newTask.trim();
    if (!title) return;

    const item = {
      id: crypto.randomUUID?.() ?? String(Date.now()),
      title,
    };

    setDailyItems((old) => ({
      ...old,
      [selectedDate]: [...(old[selectedDate] ?? []), item],
    }));

    setNewTask("");
  }

  function addRoutineTask(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const input = form.elements.namedItem("routineName");
    const title = input.value.trim();

    if (!title) return;

    setRoutine((old) => [
      ...old,
      {
        id: crypto.randomUUID?.() ?? String(Date.now()),
        title,
        enabled: true,
      },
    ]);

    input.value = "";
  }

  // 背景画像を読み込み、切り抜き編集画面を開く
  function handleBackgroundUpload(event) {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setBackgroundMessage("画像ファイルを選択してください。");
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      setCropSource(String(reader.result));
      setCropZoom(1);
      setCropX(0);
      setCropY(0);
      setBackgroundMessage("");
    };

    reader.onerror = () => {
      setBackgroundMessage("ファイルを読み込めませんでした。");
    };

    reader.readAsDataURL(file);
    event.target.value = "";
  }

  // 選択した範囲を縦長の背景画像として切り抜く
  function drawCrop(canvas, image, zoom, offsetX, offsetY) {
    const frameAspect = 3 / 4;
    const imageWidth = image.naturalWidth || image.width;
    const imageHeight = image.naturalHeight || image.height;

    if (!imageWidth || !imageHeight) return false;

    const safeZoom = Math.min(3, Math.max(1, zoom));
    let cropWidth;
    let cropHeight;

    if (imageWidth / imageHeight >= frameAspect) {
      cropHeight = imageHeight / safeZoom;
      cropWidth = cropHeight * frameAspect;
    } else {
      cropWidth = imageWidth / safeZoom;
      cropHeight = cropWidth / frameAspect;
    }

    const availableX = Math.max(0, imageWidth - cropWidth);
    const availableY = Math.max(0, imageHeight - cropHeight);

    const normalizedX =
      (Math.min(100, Math.max(-100, offsetX)) + 100) / 200;
    const normalizedY =
      (Math.min(100, Math.max(-100, offsetY)) + 100) / 200;

    const sourceX = availableX * normalizedX;
    const sourceY = availableY * normalizedY;

    canvas.width = 900;
    canvas.height = 1200;

    const context = canvas.getContext("2d");
    if (!context) return false;

    context.clearRect(0, 0, canvas.width, canvas.height);

    context.drawImage(
      image,
      sourceX,
      sourceY,
      cropWidth,
      cropHeight,
      0,
      0,
      canvas.width,
      canvas.height
    );

    return true;
  }

  // 切り抜きプレビューを更新
  useEffect(() => {
    if (!cropSource || !cropCanvasRef.current) return;

    const image = new Image();

    image.onload = () => {
      if (cropCanvasRef.current) {
        drawCrop(
          cropCanvasRef.current,
          image,
          cropZoom,
          cropX,
          cropY
        );
      }
    };

    image.src = cropSource;
  }, [cropSource, cropZoom, cropX, cropY]);

  // プレビューに表示されている画像をそのまま保存
  function applyBackgroundCrop() {
    const previewCanvas = cropCanvasRef.current;

    if (!cropSource || !previewCanvas) {
      setBackgroundMessage(
        "切り抜きプレビューを読み込めていません。"
      );
      return;
    }

    try {
      const croppedImage = previewCanvas.toDataURL(
        "image/jpeg",
        0.82
      );

      setBackgroundImage(croppedImage);
      setCropSource("");
      setBackgroundMessage("背景画像を設定しました。");
    } catch {
      setBackgroundMessage(
        "画像を保存できませんでした。別の画像をお試しください。"
      );
    }
  }

  function cancelBackgroundCrop() {
    setCropSource("");
  }

  function removeBackgroundImage() {
    setBackgroundImage("");
    setBackgroundMessage("背景画像を解除しました。");
  }

  // アプリのデータをJSONファイルとしてバックアップ
  function exportBackup() {
    try {
      const backupData = {
        format: "guitar-routine-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        data: {
          routine,
          dailyItems,
          completed,
          backgroundImage,
          backgroundOpacity,
        },
      };

      const blob = new Blob(
        [JSON.stringify(backupData, null, 2)],
        { type: "application/json" }
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      const today = new Date();
      const date = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0"),
      ].join("-");

      link.href = url;
      link.download = `guitar-routine-backup-${date}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBackupMessage("バックアップを保存しました。");
    } catch {
      setBackupMessage("バックアップに失敗しました。");
    }
  }

  // JSONファイルからアプリのデータを復元
  async function importBackup(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const fileText = await file.text();
      const backup = JSON.parse(fileText);
      const data = backup?.data;

      const isPlainObject = (value) =>
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);

      const validRoutine =
        Array.isArray(data?.routine) &&
        data.routine.every(
          (item) =>
            isPlainObject(item) &&
            typeof item.id === "string" &&
            typeof item.title === "string" &&
            typeof item.enabled === "boolean"
        );

      const validDailyItems =
        isPlainObject(data?.dailyItems) &&
        Object.values(data.dailyItems).every(
          (items) =>
            Array.isArray(items) &&
            items.every(
              (item) =>
                isPlainObject(item) &&
                typeof item.id === "string" &&
                typeof item.title === "string"
            )
        );

      const validCompleted =
        isPlainObject(data?.completed) &&
        Object.values(data.completed).every(
          (value) => typeof value === "boolean"
        );

      const valid =
        backup?.format === "guitar-routine-backup" &&
        backup?.version === 1 &&
        validRoutine &&
        validDailyItems &&
        validCompleted &&
        typeof data.backgroundImage === "string" &&
        Number.isFinite(data.backgroundOpacity) &&
        data.backgroundOpacity >= 5 &&
        data.backgroundOpacity <= 40;

      if (!valid) {
        setBackupMessage(
          "バックアップファイルの形式が正しくありません。"
        );
        return;
      }

      const confirmed = window.confirm(
        "現在のデータをバックアップの内容で置き換えます。\nよろしいですか？"
      );

      if (!confirmed) return;

      // 保存できることを確認してから画面の状態を更新
      const restoredData = {
        routine: data.routine,
        dailyItems: data.dailyItems,
        completed: data.completed,
        backgroundImage: data.backgroundImage,
        backgroundOpacity: data.backgroundOpacity,
      };

      localStorage.setItem(STORAGE_KEY, JSON.stringify(restoredData));

      setRoutine(restoredData.routine);
      setDailyItems(restoredData.dailyItems);
      setCompleted(restoredData.completed);
      setBackgroundImage(restoredData.backgroundImage);
      setBackgroundOpacity(restoredData.backgroundOpacity);
      setCropSource("");
      setBackupMessage("データを復元しました。");
    } catch {
      setBackupMessage(
        "ファイルを読み込めませんでした。保存容量が不足している可能性もあります。"
      );
    } finally {
      event.target.value = "";
    }
  }

  function changeMonth(offset) {
    setMonth(
      (old) => new Date(old.getFullYear(), old.getMonth() + offset, 1)
    );
  }

  // メトロノームのクリック音
  function playClick(isAccent) {
    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) return;

    if (!audioRef.current) {
      audioRef.current = new AudioContextClass();
    }

    const context = audioRef.current;

    if (context.state === "suspended") {
      context.resume();
    }

    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = "sine";
    oscillator.frequency.value = isAccent ? 1250 : 850;

    gain.gain.setValueAtTime(
      Math.max(0.001, (volume / 100) * 0.18),
      context.currentTime
    );

    gain.gain.exponentialRampToValueAtTime(
      0.001,
      context.currentTime + 0.055
    );

    oscillator.connect(gain);
    gain.connect(context.destination);

    oscillator.start();
    oscillator.stop(context.currentTime + 0.06);
  }

  function stopMetronome() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
    }

    timerRef.current = null;
    setIsPlaying(false);
    setBeat(0);
    beatRef.current = 0;
  }

  function startMetronome() {
    if (isPlaying) {
      stopMetronome();
      return;
    }

    const interval = 60000 / bpm;
    beatRef.current = 0;

    const tick = () => {
      const currentBeat = beatRef.current % timeSignature;

      setBeat(currentBeat + 1);
      playClick(currentBeat === 0);

      beatRef.current += 1;
    };

    tick();

    timerRef.current = window.setInterval(tick, interval);
    setIsPlaying(true);
  }

  // BPMまたは拍子を変更したら、いったん停止
  useEffect(() => {
    if (isPlaying) {
      stopMetronome();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bpm, timeSignature]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
      }

      if (audioRef.current) {
        audioRef.current.close();
      }
    };
  }, []);

  function tapTempo() {
    const now = Date.now();

    const nextTimes = [...tapTimes, now]
      .filter((time) => now - time < 2500)
      .slice(-5);

    setTapTimes(nextTimes);

    if (nextTimes.length >= 2) {
      const intervals = nextTimes
        .slice(1)
        .map((time, index) => time - nextTimes[index]);

      const average =
        intervals.reduce((sum, value) => sum + value, 0) /
        intervals.length;

      const calculatedBpm = Math.round(60000 / average);

      setBpm(Math.min(240, Math.max(40, calculatedBpm)));
    }
  }

  // カレンダーの日付一覧
  const firstDay = new Date(
    month.getFullYear(),
    month.getMonth(),
    1
  ).getDay();

  const daysInMonth = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0
  ).getDate();

  const calendarCells = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];

  const monthLabel = `${month.getFullYear()}年${month.getMonth() + 1}月`;
  const selectedDateObject = new Date(`${selectedDate}T12:00:00`);

  return (
    <div
      className="app-shell"
      style={{
        backgroundImage: backgroundImage
          ? `linear-gradient(rgba(8, 14, 25, ${
              1 - backgroundOpacity / 100
            }), rgba(8, 14, 25, ${
              1 - backgroundOpacity / 100
            })), url("${backgroundImage}")`
          : undefined,
        backgroundSize: "100% 100%, contain",
        backgroundPosition: "center center, center center",
        backgroundRepeat: "no-repeat, no-repeat",
        backgroundAttachment: "fixed, fixed",
      }}
    >
      <header className="topbar">
        <div className="brand-mark">♪</div>

        <div>
          <div className="brand-title">Guitar Routine</div>
          <div className="brand-subtitle">
            毎日の練習を、少しずつ。
          </div>
        </div>

        <span className="topbar-spacer" />

        <span className="local-label">この端末に保存</span>
      </header>

      <main>
        {view === "calendar" && (
          <section className="page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">PRACTICE CALENDAR</p>
                <h1>練習カレンダー</h1>
              </div>

              <span className="today-pill">
                今日 {today.getDate()}日
              </span>
            </div>

            <div className="calendar-card">
              <div className="month-row">
                <button
                  className="icon-button"
                  onClick={() => changeMonth(-1)}
                  aria-label="前の月"
                >
                  ‹
                </button>

                <h2>{monthLabel}</h2>

                <button
                  className="icon-button"
                  onClick={() => changeMonth(1)}
                  aria-label="次の月"
                >
                  ›
                </button>
              </div>

              <div className="calendar-grid weekday-row">
                {WEEKDAYS.map((day) => (
                  <div key={day}>{day}</div>
                ))}
              </div>

              <div className="calendar-grid">
                {calendarCells.map((day, index) => {
                  if (!day) {
                    return (
                      <div
                        className="calendar-empty"
                        key={`empty-${index}`}
                      />
                    );
                  }

                  const date = new Date(
                    month.getFullYear(),
                    month.getMonth(),
                    day
                  );

                  const key = dateKey(date);
                  const isToday = key === dateKey(today);
                  const isSelected = key === selectedDate;

                  const fixedItems = routine.filter(
                    (item) => item.enabled
                  );

                  const fixedDone = fixedItems.filter(
                    (item) =>
                      completed[`${key}|routine:${item.id}`]
                  ).length;

                  const allDailyTasksCompleted =
                    fixedItems.length > 0 &&
                    fixedDone === fixedItems.length;

                  return (
                    <button
                      key={key}
                      className={[
                        "day-cell",
                        isSelected ? "selected" : "",
                        isToday ? "today" : "",
                      ].join(" ")}
                      onClick={() => setSelectedDate(key)}
                    >
                      <span>{day}</span>

                      {allDailyTasksCompleted && (
                        <span
                          className="calendar-complete-mark"
                          aria-label="毎日の練習完了"
                          title="毎日の練習完了"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="section-heading">
              <div>
                <p className="eyebrow">DAILY CHECKLIST</p>
                <h2>
                  {selectedDateObject.getMonth() + 1}月
                  {selectedDateObject.getDate()}日の練習
                </h2>
              </div>

              <span className="progress-text">
                {doneCount}/{selectedTasks.length} 完了
              </span>
            </div>

            <div className="progress-track">
              <div style={{ width: `${progress}%` }} />
            </div>

            <div className="task-card">
              {selectedTasks.length === 0 ? (
                <p className="empty-state">
                  練習メニューがありません。下から追加できます。
                </p>
              ) : (
                selectedTasks.map((task) => {
                  const isDone = Boolean(
                    completed[`${selectedDate}|${task.key}`]
                  );

                  return (
                    <div
                      className={`task-row ${isDone ? "is-done" : ""}`}
                      key={task.key}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                      }}
                    >
                      <label
                        style={{
                          display: "flex",
                          alignItems: "center",
                          flex: 1,
                          minWidth: 0,
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isDone}
                          onChange={() => toggleTask(task)}
                        />

                        <span className="custom-check">
                          {isDone ? "✓" : ""}
                        </span>

                        <span className="task-title">
                          {task.title}
                        </span>

                        <span className="task-kind">
                          {task.source === "routine" ? "毎日" : "個別"}
                        </span>
                      </label>

                      {task.source === "daily" && (
                        <button
                          className="delete-button"
                          type="button"
                          onClick={() => deleteDailyTask(task)}
                        >
                          削除
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <form className="add-task-form" onSubmit={addDailyTask}>
              <input
                value={newTask}
                onChange={(event) => setNewTask(event.target.value)}
                placeholder="この日だけの練習を追加"
              />

              <button className="secondary-button" type="submit">
                追加
              </button>
            </form>

            <button
              className="text-button"
              onClick={() => setView("manage")}
            >
              毎日のメニューを管理する
            </button>
          </section>
        )}

        {view === "manage" && (
          <section className="page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">DAILY ROUTINE</p>
                <h1>毎日のメニュー</h1>
              </div>
            </div>

            <p className="page-note">
              ここで有効にしたメニューは、毎日の日付に表示されます。
            </p>

            <div className="task-card">
              {routine.map((item) => (
                <div className="manage-row" key={item.id}>
                  <label className="manage-label">
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      onChange={(event) =>
                        setRoutine((old) =>
                          old.map((current) =>
                            current.id === item.id
                              ? {
                                  ...current,
                                  enabled: event.target.checked,
                                }
                              : current
                          )
                        )
                      }
                    />

                    <span>{item.title}</span>
                  </label>

                  <button
                    className="delete-button"
                    type="button"
                    onClick={() => deleteRoutineTask(item)}
                  >
                    削除
                  </button>
                </div>
              ))}
            </div>

            <form className="add-task-form" onSubmit={addRoutineTask}>
              <input
                name="routineName"
                placeholder="毎日行う練習メニュー"
              />

              <button className="secondary-button" type="submit">
                追加
              </button>
            </form>

            <div className="background-settings">
              <div className="background-settings-heading">
                <div>
                  <p className="eyebrow">APPEARANCE</p>
                  <h2>背景画像</h2>
                </div>

                <span className="background-status">
                  {backgroundImage ? "設定中" : "未設定"}
                </span>
              </div>

              <p className="page-note">
                端末の写真から画像を選べます。画像は縮小してこのブラウザ内に保存します。
              </p>

              <label className="upload-button">
                <span>
                  {backgroundImage ? "別の画像を選ぶ" : "写真をアップロード"}
                </span>

                <input
                  type="file"
                  accept="image/*"
                  onChange={handleBackgroundUpload}
                />
              </label>

              {cropSource && (
                <div className="crop-editor">
                  <div className="crop-editor-heading">
                    <strong>背景に使う範囲を選択</strong>
                    <span>プレビューは縦長に切り抜かれます</span>
                  </div>

                  <div className="crop-preview-frame">
                    <canvas
                      ref={cropCanvasRef}
                      className="crop-preview-canvas"
                      aria-label="背景画像の切り抜きプレビュー"
                    />
                  </div>

                  <div className="crop-control">
                    <div className="crop-control-label">
                      <label htmlFor="crop-zoom">拡大・縮小</label>
                      <span>{cropZoom.toFixed(1)}倍</span>
                    </div>

                    <input
                      id="crop-zoom"
                      className="range-input"
                      type="range"
                      min="1"
                      max="3"
                      step="0.05"
                      value={cropZoom}
                      onChange={(event) =>
                        setCropZoom(Number(event.target.value))
                      }
                    />
                  </div>

                  <div className="crop-control">
                    <div className="crop-control-label">
                      <label htmlFor="crop-x">左右の位置</label>
                    </div>

                    <input
                      id="crop-x"
                      className="range-input"
                      type="range"
                      min="-100"
                      max="100"
                      value={cropX}
                      onChange={(event) =>
                        setCropX(Number(event.target.value))
                      }
                    />
                  </div>

                  <div className="crop-control">
                    <div className="crop-control-label">
                      <label htmlFor="crop-y">上下の位置</label>
                    </div>

                    <input
                      id="crop-y"
                      className="range-input"
                      type="range"
                      min="-100"
                      max="100"
                      value={cropY}
                      onChange={(event) =>
                        setCropY(Number(event.target.value))
                      }
                    />
                  </div>

                  <div className="crop-actions">
                    <button
                      className="secondary-button"
                      type="button"
                      onClick={cancelBackgroundCrop}
                    >
                      キャンセル
                    </button>

                    <button
                      className="primary-button"
                      type="button"
                      onClick={applyBackgroundCrop}
                    >
                      この範囲で設定
                    </button>
                  </div>
                </div>
              )}

              {backgroundImage && (
                <>
                  <div className="background-opacity-row">
                    <label htmlFor="background-opacity">
                      背景の濃さ
                    </label>

                    <span>{backgroundOpacity}%</span>
                  </div>

                  <input
                    id="background-opacity"
                    className="range-input"
                    type="range"
                    min="5"
                    max="40"
                    value={backgroundOpacity}
                    onChange={(event) =>
                      setBackgroundOpacity(Number(event.target.value))
                    }
                  />

                  <p className="background-help">
                    数値を小さくすると、背景がより薄く表示されます。
                  </p>

                  <button
                    className="remove-background-button"
                    onClick={removeBackgroundImage}
                  >
                    背景画像を解除する
                  </button>
                </>
              )}

              {backgroundMessage && (
                <p className="background-message" role="status">
                  {backgroundMessage}
                </p>
              )}
            </div>

            <div className="background-settings">
              <div className="background-settings-heading">
                <div>
                  <p className="eyebrow">DATA MANAGEMENT</p>
                  <h2>データの引き継ぎ</h2>
                </div>
              </div>

              <p className="page-note">
                練習メニューや達成状況、背景画像をファイルに保存できます。
                別の端末に移すときにも使えます。
              </p>

              <button
                className="primary-button"
                type="button"
                onClick={exportBackup}
              >
                バックアップを保存
              </button>

              <button
                className="secondary-button"
                type="button"
                onClick={() => backupInputRef.current?.click()}
              >
                バックアップから復元
              </button>

              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                onChange={importBackup}
                style={{ display: "none" }}
              />

              {backupMessage && (
                <p className="background-message" role="status">
                  {backupMessage}
                </p>
              )}
            </div>

            <button
              className="text-button"
              onClick={() => setView("calendar")}
            >
              カレンダーに戻る
            </button>
          </section>
        )}

        {view === "metronome" && (
          <section className="page metronome-page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">METRONOME</p>
                <h1>メトロノーム</h1>
              </div>
            </div>

            <div className="metro-card">
              <div className="beat-indicators">
                {Array.from({ length: timeSignature }, (_, index) => (
                  <span
                    key={index}
                    className={
                      isPlaying && beat === index + 1 ? "active" : ""
                    }
                  />
                ))}
              </div>

              <div className="bpm-display">
                <strong>{bpm}</strong>
                <span>BPM</span>
              </div>

              <input
                className="range-input"
                aria-label="BPM"
                type="range"
                min="40"
                max="240"
                value={bpm}
                onChange={(event) =>
                  setBpm(Number(event.target.value))
                }
              />

              <div className="bpm-controls">
                <button
                  onClick={() => setBpm((value) => Math.max(40, value - 1))}
                >
                  −
                </button>

                <input
                  aria-label="BPM数値"
                  type="number"
                  min="40"
                  max="240"
                  value={bpm}
                  onChange={(event) =>
                    setBpm(
                      Math.min(
                        240,
                        Math.max(40, Number(event.target.value) || 40)
                      )
                    )
                  }
                />

                <button
                  onClick={() => setBpm((value) => Math.min(240, value + 1))}
                >
                  ＋
                </button>
              </div>

              <button
                className="primary-button play-button"
                onClick={startMetronome}
              >
                {isPlaying ? "停止する" : "再生する"}
              </button>
            </div>

            <div className="settings-card">
              <div className="setting-row">
                <div>
                  <strong>音量</strong>
                  <small>クリック音の大きさ</small>
                </div>

                <span>{volume}%</span>
              </div>

              <input
                className="range-input"
                type="range"
                min="0"
                max="100"
                value={volume}
                onChange={(event) =>
                  setVolume(Number(event.target.value))
                }
              />

              <div className="setting-row">
                <div>
                  <strong>拍子</strong>
                  <small>1拍目にアクセント</small>
                </div>

                <select
                  value={timeSignature}
                  onChange={(event) =>
                    setTimeSignature(Number(event.target.value))
                  }
                >
                  <option value={2}>2/4</option>
                  <option value={3}>3/4</option>
                  <option value={4}>4/4</option>
                  <option value={6}>6/8</option>
                </select>
              </div>

              <button
                className="secondary-button tap-button"
                onClick={tapTempo}
              >
                タップテンポ
              </button>

              {tapTimes.length > 0 && (
                <small className="hint-text">
                  リズムに合わせて複数回タップしてください
                </small>
              )}
            </div>

            <p className="page-note">
              音はこの画面を開いて再生している間に鳴ります。
              画面ロック中の再生は保証されません。
            </p>
          </section>
        )}
      </main>

      <nav className="bottom-nav">
        <button
          className={
            view === "calendar" || view === "manage" ? "active" : ""
          }
          onClick={() => setView("calendar")}
        >
          <span>▦</span>
          カレンダー
        </button>

        <button
          className={view === "metronome" ? "active" : ""}
          onClick={() => setView("metronome")}
        >
          <span>♩</span>
          メトロノーム
        </button>

        <button
          className={view === "manage" ? "active" : ""}
          onClick={() => setView("manage")}
        >
          <span>☷</span>
          メニュー管理
        </button>
      </nav>
    </div>
  );
}