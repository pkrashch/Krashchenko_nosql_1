// queries/part3_indexes.js
// Запуск: mongosh "ВАШ_URI" --quiet --file queries/part3_indexes.js

db = db.getSiblingDB("spotify");

const title = (text) => print("\n=== " + text + " ===");

// Збирає назви стадій виграшного плану зверху вниз
function stages(plan) {
  const children = plan.inputStages || (plan.inputStage ? [plan.inputStage] : []);
  return [plan.stage, ...children.flatMap(stages)];
}

function indexNames(plan) {
  const children = plan.inputStages || (plan.inputStage ? [plan.inputStage] : []);
  return [plan.indexName, ...children.flatMap(indexNames)].filter(Boolean);
}

// Виводить ключові поля explain("executionStats")
function report(label, cursor) {
  const result = cursor.explain("executionStats");
  const plan = result.queryPlanner.winningPlan.queryPlan || result.queryPlanner.winningPlan;
  const stats = result.executionStats;
  print("\n" + label);
  printjson({
    stages: stages(plan).join(" <- "),
    indexName: indexNames(plan).join(", ") || null,
    nReturned: stats.nReturned,
    totalKeysExamined: stats.totalKeysExamined,
    totalDocsExamined: stats.totalDocsExamined,
    executionTimeMillis: stats.executionTimeMillis
  });
}

// Прибираємо старі індекси (крім _id), щоб замір "до" був чесним при повторному запуску
db.tracks.dropIndexes();


// ======================================================
// Завдання 1. Аналіз запиту та індексація
// ======================================================
title("Завдання 1. Поп-треки з високою danceability");

const popQuery = () =>
  db.tracks.find({
    track_genre: "pop",
    "audio_features.danceability": { $gte: 0.7 }
  }).sort({ popularity: -1 });

report("До створення індексу:", popQuery());

// Порядок полів за правилом ESR: Equality -> Sort -> Range
db.tracks.createIndex(
  { track_genre: 1, popularity: -1, "audio_features.danceability": 1 },
  { name: "genre_popularity_danceability" }
);

report("Після створення індексу:", popQuery());


// ======================================================
// Завдання 2. Індекс для пошуку музики для роботи
// ======================================================
title("Завдання 2. Музика для роботи");

const workQuery = () =>
  db.tracks.find({
    explicit: false,
    "audio_features.instrumentalness": { $gt: 0.5 },
    "audio_features.speechiness": { $lt: 0.1 }
  });

report("До створення індексу:", workQuery());

// explicit - точний збіг, тому перше; далі два діапазони,
// першим із них instrumentalness, бо він відсіює більше документів
db.tracks.createIndex(
  {
    explicit: 1,
    "audio_features.instrumentalness": 1,
    "audio_features.speechiness": 1
  },
  { name: "explicit_instrumentalness_speechiness" }
);

report("Після створення індексу:", workQuery());


// ======================================================
// Завдання 3. Покривний запит
// ======================================================
title("Завдання 3. Чи є запит покривним");

const coveredFilter = { track_genre: "pop", popularity: { $gte: 70 } };

report("Запит з умови (без проєкції):", db.tracks.find(coveredFilter));

report(
  "Той самий запит із проєкцією лише на поля індексу:",
  db.tracks.find(coveredFilter, { _id: 0, track_genre: 1, popularity: 1 })
);

title("Індекси колекції tracks");
db.tracks.getIndexes().forEach((index) => print(index.name + ": " + EJSON.stringify(index.key)));
