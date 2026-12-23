// queries/part2_queries.js
// Запуск: mongosh "ВАШ_URI" --quiet --file queries/part2_queries.js

db = db.getSiblingDB("spotify");

const show = (doc) => print(EJSON.stringify(doc));
const title = (text) => print("\n=== " + text + " ===");


// ======================================================
// Завдання 1. Треки для вечірки
// danceability > 0.7, energy > 0.7, тривалість 3-5 хвилин
// ======================================================
title("Завдання 1. Треки для вечірки");

const partyFilter = {
  "audio_features.danceability": { $gt: 0.7 },
  "audio_features.energy": { $gt: 0.7 },
  duration_ms: { $gte: 180000, $lte: 300000 }
};

print("Знайдено документів: " + db.tracks.countDocuments(partyFilter));
print("Унікальних треків (track_id): " + db.tracks.distinct("track_id", partyFilter).length);
print("Перші 10 за популярністю:");

db.tracks.find(partyFilter, {
  _id: 0,
  track_name: 1,
  artists: 1,
  track_genre: 1,
  popularity: 1,
  duration_sec: 1,
  "audio_features.danceability": 1,
  "audio_features.energy": 1
})
  .sort({ popularity: -1, track_id: 1, track_genre: 1 })
  .limit(10)
  .forEach(show);


// ======================================================
// Завдання 2. Виконавці, у яких усі треки популярні
// мінімум 3 треки, мінімальна популярність >= 60, топ-20
// ======================================================
title("Завдання 2. Виконавці, у яких усі треки популярні");

db.tracks.aggregate([
  // Один документ на кожного виконавця треку
  { $unwind: "$artists" },

  // Той самий track_id повторюється в різних жанрах,
  // тому спершу лишаємо один запис на пару "виконавець + трек".
  // Якщо популярність у дублях різна, беремо найнижчу (суворіша перевірка).
  {
    $group: {
      _id: { artist: "$artists", track_id: "$track_id" },
      popularity: { $min: "$popularity" }
    }
  },

  // Рахуємо показники виконавця вже за унікальними треками
  {
    $group: {
      _id: "$_id.artist",
      track_count: { $sum: 1 },
      min_popularity: { $min: "$popularity" },
      avg_popularity: { $avg: "$popularity" }
    }
  },

  { $match: { track_count: { $gte: 3 }, min_popularity: { $gte: 60 } } },

  // Топ-20 за середньою популярністю; сортуємо до округлення
  { $sort: { avg_popularity: -1, track_count: -1, _id: 1 } },
  { $limit: 20 },

  {
    $project: {
      _id: 0,
      artist: "$_id",
      track_count: 1,
      min_popularity: 1,
      avg_popularity: { $round: ["$avg_popularity", 1] }
    }
  }
]).forEach(show);


// ======================================================
// Завдання 3. Нетипові треки
// tempo > середнє жанру + 2 * стандартне відхилення жанру
// ======================================================
title("Завдання 3. Нетипові треки за темпом");

const outliersPipeline = [
  // Статистика жанру + список його треків
  {
    $group: {
      _id: "$track_genre",
      avg_tempo: { $avg: "$audio_features.tempo" },
      std_tempo: { $stdDevPop: "$audio_features.tempo" },
      tracks: {
        $push: {
          _id: "$_id",
          track_name: "$track_name",
          popularity: "$popularity",
          artists: "$artists",
          audio_features: { tempo: "$audio_features.tempo" }
        }
      }
    }
  },

  // Поріг рахуємо без округлення, щоб не втратити треки на межі
  {
    $addFields: {
      threshold: { $add: ["$avg_tempo", { $multiply: [2, "$std_tempo"] }] }
    }
  },

  // Лишаємо тільки треки, швидші за поріг
  {
    $project: {
      _id: 0,
      genre: "$_id",
      avg_tempo: { $round: ["$avg_tempo", 1] },
      outlier_threshold: { $round: ["$threshold", 1] },
      outlier_tracks: {
        $filter: {
          input: "$tracks",
          as: "track",
          cond: { $gt: ["$$track.audio_features.tempo", "$threshold"] }
        }
      }
    }
  },

  { $sort: { genre: 1 } }
];

const genres = db.tracks.aggregate(outliersPipeline).toArray();
const totalOutliers = genres.reduce((sum, g) => sum + g.outlier_tracks.length, 0);

print("Жанрів: " + genres.length);
print("Жанрів без нетипових треків: " + genres.filter((g) => g.outlier_tracks.length === 0).length);
print("Нетипових треків усього: " + totalOutliers);

print("\nУсі жанри (жанр | середній темп | поріг | кількість нетипових треків):");
genres.forEach((g) =>
  print([g.genre, g.avg_tempo, g.outlier_threshold, g.outlier_tracks.length].join(" | "))
);

print("\nПриклад повного документа (перші 3 треки жанру):");
print(EJSON.stringify({ ...genres[0], outlier_tracks: genres[0].outlier_tracks.slice(0, 3) }, null, 2));


// ======================================================
// Завдання 4. Треки для фонової роботи
// тихі, майже без мови, інструментальні, без explicit
// ======================================================
title("Завдання 4. Треки для фонової роботи");

const focusFilter = {
  "audio_features.loudness": { $lt: -10 },
  "audio_features.speechiness": { $lt: 0.1 },
  "audio_features.instrumentalness": { $gt: 0.5 },
  explicit: false
};

print("Знайдено документів: " + db.tracks.countDocuments(focusFilter));
print("Унікальних треків (track_id): " + db.tracks.distinct("track_id", focusFilter).length);
print("Перші 10 за популярністю:");

db.tracks.find(focusFilter, {
  _id: 0,
  track_name: 1,
  artists: 1,
  track_genre: 1,
  popularity: 1,
  explicit: 1,
  "audio_features.loudness": 1,
  "audio_features.speechiness": 1,
  "audio_features.instrumentalness": 1
})
  .sort({ popularity: -1, track_id: 1, track_genre: 1 })
  .limit(10)
  .forEach(show);
