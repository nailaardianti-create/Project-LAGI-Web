/*
 * LAGI — Explainable scoring engine
 * ---------------------------------
 * Circular Score = potential for a useful second life, 0–100.
 * Recommendation = action with the highest suitability score.
 *
 * The model is deliberately deterministic and explainable:
 * - Condition:     35%
 * - Age:           15%
 * - Still needed:  25%
 * - Repairability: 25%
 *
 * Category is NOT used to inflate the Circular Score. It only changes
 * which circular action is the best fit (Repair / Sell / Donate / etc.).
 *
 * This is a decision-support heuristic, not a scientific life-cycle
 * assessment or a prediction model.
 */

const LAGI_SCORE_MODEL = {
  featureWeights: {
    condition: 0.35,
    age: 0.15,
    needed: 0.25,
    repairable: 0.25
  },

  condition: {
    good: 95,
    light: 75,
    heavy: 45,
    dead: 15
  },

  age: {
    new: 95,
    mid: 80,
    old: 60,
    "very-old": 35
  },

  needed: {
    yes: 95,
    maybe: 60,
    no: 20
  },

  repairable: {
    yes: 90,
    cost: 60,
    no: 25
  }
};

const ACTIONS = [
  "Repair",
  "Sell",
  "Donate",
  "Reuse",
  "Repurpose",
  "Recycle"
];

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function weighted(values, weights) {
  return values.reduce(
    (sum, value, index) => sum + value * weights[index],
    0
  );
}

function getFeatureScore(answer) {
  const {
    category,
    condition,
    age,
    needed,
    repairable
  } = answer;

  const circularScore = Math.round(
    weighted(
      [
        LAGI_SCORE_MODEL.condition[condition] ?? 50,
        LAGI_SCORE_MODEL.age[age] ?? 50,
        LAGI_SCORE_MODEL.needed[needed] ?? 50,
        LAGI_SCORE_MODEL.repairable[repairable] ?? 50
      ],
      [
        LAGI_SCORE_MODEL.featureWeights.condition,
        LAGI_SCORE_MODEL.featureWeights.age,
        LAGI_SCORE_MODEL.featureWeights.needed,
        LAGI_SCORE_MODEL.featureWeights.repairable
      ]
    )
  );

  const categoryMultiplier = {
    electronic: {
      Repair: 1.08,
      Sell: 1.04,
      Donate: 0.90,
      Reuse: 0.86,
      Repurpose: 0.55,
      Recycle: 0.98
    },

    fashion: {
      Repair: 0.98,
      Sell: 1.03,
      Donate: 1.08,
      Reuse: 0.92,
      Repurpose: 1.10,
      Recycle: 0.92
    },

    shoe: {
      Repair: 1.03,
      Sell: 1.02,
      Donate: 1.05,
      Reuse: 0.95,
      Repurpose: 1.06,
      Recycle: 0.90
    },

    furniture: {
      Repair: 1.10,
      Sell: 1.03,
      Donate: 1.04,
      Reuse: 1.02,
      Repurpose: 0.98,
      Recycle: 0.78
    },

    home: {
      Repair: 1.04,
      Sell: 0.98,
      Donate: 1.05,
      Reuse: 1.06,
      Repurpose: 1.00,
      Recycle: 0.88
    },

    other: {
      Repair: 0.98,
      Sell: 1.00,
      Donate: 1.00,
      Reuse: 1.02,
      Repurpose: 0.95,
      Recycle: 1.00
    }
  }[category] || {
    Repair: 1,
    Sell: 1,
    Donate: 1,
    Reuse: 1,
    Repurpose: 1,
    Recycle: 1
  };

  const conditionScore = conditionValue(condition);
  const neededScore = neededValue(needed);
  const repairableScore = repairableValue(repairable);
  const ageScore = ageValue(age);

  const actionScores = {
    Repair: weighted(
      [
        conditionScore,
        repairableScore,
        neededScore,
        ageScore
      ],
      [
        0.42,
        0.33,
        0.15,
        0.10
      ]
    ),

    Sell: weighted(
      [
        conditionScore,
        100 - neededScore,
        ageScore,
        categoryValue(category)
      ],
      [
        0.45,
        0.20,
        0.15,
        0.20
      ]
    ),

    Donate: weighted(
      [
        conditionScore,
        100 - neededScore,
        categoryValue(category),
        repairableScore
      ],
      [
        0.45,
        0.25,
        0.20,
        0.10
      ]
    ),

    Reuse: weighted(
      [
        conditionScore,
        ageScore,
        neededScore,
        categoryValue(category)
      ],
      [
        0.38,
        0.18,
        0.24,
        0.20
      ]
    ),

    Repurpose: weighted(
      [
        100 - conditionScore,
        100 - neededScore,
        categoryRepurposeFit(category),
        ageScore
      ],
      [
        0.30,
        0.25,
        0.30,
        0.15
      ]
    ),

    Recycle: weighted(
      [
        100 - conditionScore,
        100 - repairableScore,
        ageScore,
        categoryRecycleFit(category)
      ],
      [
        0.42,
        0.28,
        0.12,
        0.18
      ]
    )
  };

  Object.keys(actionScores).forEach(action => {
    actionScores[action] = clamp(
      actionScores[action] * categoryMultiplier[action]
    );
  });

  if (
    conditionScore >= 75 &&
    repairableScore >= 60
  ) {
    actionScores.Recycle -= 18;
  }

  if (
    neededScore >= 90 &&
    conditionScore >= 45 &&
    repairableScore >= 60
  ) {
    actionScores.Repair += 8;
  }

  if (
    neededScore <= 30 &&
    conditionScore >= 75
  ) {
    actionScores.Sell += 7;
    actionScores.Donate += 7;
  }

  if (
    conditionScore <= 20 &&
    repairableScore <= 30
  ) {
    actionScores.Recycle += 14;
    actionScores.Repair -= 12;
  }

  const ranked = Object.entries(actionScores)
    .sort((a, b) => b[1] - a[1]);

  const top = ranked[0];
  const second = ranked[1];

  const confidence = clamp(
    Math.round(
      55 + (top[1] - second[1]) * 1.9
    ),
    55,
    98
  );

  return {
    score: clamp(circularScore, 10, 98),
    recommendation: top[0],
    confidence,
    actionScores,

    rankedActions: ranked.map(
      ([action, value]) => ({
        action,
        score: Math.round(value)
      })
    )
  };
}

function conditionValue(value) {
  return LAGI_SCORE_MODEL.condition[value] ?? 50;
}

function ageValue(value) {
  return LAGI_SCORE_MODEL.age[value] ?? 50;
}

function neededValue(value) {
  return LAGI_SCORE_MODEL.needed[value] ?? 50;
}

function repairableValue(value) {
  return LAGI_SCORE_MODEL.repairable[value] ?? 50;
}

function categoryValue(category) {
  return {
    electronic: 65,
    fashion: 85,
    shoe: 80,
    furniture: 90,
    home: 82,
    other: 60
  }[category] ?? 60;
}

function categoryRepurposeFit(category) {
  return {
    electronic: 42,
    fashion: 95,
    shoe: 90,
    furniture: 88,
    home: 94,
    other: 65
  }[category] ?? 65;
}

function categoryRecycleFit(category) {
  return {
    electronic: 96,
    fashion: 82,
    shoe: 80,
    furniture: 65,
    home: 88,
    other: 75
  }[category] ?? 75;
}

function getRecommendationCopy(
  recommendation,
  answer
) {
  const copies = {
    Repair: {
      title: "Repair",

      description:
        "Barang ini punya peluang baik untuk diselamatkan. Memperbaikinya dapat memperpanjang masa pakai.",

      alternatives: [
        "Reuse",
        "Sell",
        "Donate"
      ],

      reasons: [
        "Kondisi barang masih memberi ruang untuk diperbaiki.",
        "Ada kemauan untuk memperbaikinya.",

        answer.needed === "yes"
          ? "Kamu masih membutuhkannya, jadi memperpanjang masa pakai punya nilai lebih."
          : "Memperbaikinya masih masuk akal sebelum mempertimbangkan pembuangan."
      ]
    },

    Sell: {
      title: "Sell",

      description:
        "Barang masih punya nilai guna dan berpotensi dialihkan ke pemilik baru.",

      alternatives: [
        "Donate",
        "Reuse",
        "Repair"
      ],

      reasons: [
        "Kondisi barang masih cukup baik untuk berpindah tangan.",
        "Kamu tidak terlalu membutuhkannya lagi.",
        "Menjual kembali dapat mempertahankan nilai guna barang."
      ]
    },

    Donate: {
      title: "Donate",

      description:
        "Barang masih layak digunakan dan dapat memberikan manfaat bagi orang lain.",

      alternatives: [
        "Sell",
        "Reuse",
        "Repair"
      ],

      reasons: [
        "Kondisi barang masih cukup layak.",
        "Kamu sudah tidak terlalu membutuhkannya.",
        "Barang berpotensi digunakan kembali oleh orang lain."
      ]
    },

    Reuse: {
      title: "Reuse",

      description:
        "Barang belum perlu dibuang. Pemakaian ulang adalah opsi sederhana untuk memperpanjang masa pakainya.",

      alternatives: [
        "Repair",
        "Sell",
        "Donate"
      ],

      reasons: [
        "Barang masih memiliki kegunaan.",
        "Memakai ulang menghindari pembuangan yang terlalu cepat.",
        "Usia barang masih mendukung penggunaan lanjutan."
      ]
    },

    Repurpose: {
      title: "Repurpose",

      description:
        "Fungsi awalnya mungkin berkurang, tetapi materialnya masih cocok diberi fungsi baru.",

      alternatives: [
        "Repair",
        "Donate",
        "Recycle"
      ],

      reasons: [
        "Kondisi tidak lagi ideal untuk fungsi awal.",
        "Kategori barang punya potensi untuk diubah fungsinya.",
        "Memberi fungsi baru dapat menghindari pembuangan langsung."
      ]
    },

    Recycle: {
      title: "Recycle",

      description:
        "Pemakaian kembali atau perbaikan sudah kurang ideal, sehingga pengelolaan melalui daur ulang lebih masuk akal.",

      alternatives: [
        "Repair",
        "Repurpose",
        "Donate"
      ],

      reasons: [
        "Kondisi barang sudah cukup rendah untuk pemakaian biasa.",
        "Potensi perbaikan relatif kecil.",
        "Pengelolaan material menjadi pilihan yang lebih tepat daripada membuang sembarangan."
      ]
    }
  };

  return copies[recommendation] || copies.Recycle;
}

function calculateLagiResult(answer) {
  const scoring = getFeatureScore(answer);
  const copy = getRecommendationCopy(
    scoring.recommendation,
    answer
  );

  return {
    ...scoring,
    ...copy,

    scoreLabel:
      scoring.score >= 80
        ? "Potensi tinggi"
        : scoring.score >= 60
          ? "Masih layak dipertimbangkan"
          : scoring.score >= 40
            ? "Potensi terbatas"
            : "Potensi rendah"
  };
}