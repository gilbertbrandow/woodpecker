export const tableContracts = {
  "adminUsers": {
    "name": "adminUsers",
    "path": "/admin/users",
    "pathParams": [],
    "search": true,
    "filters": {
      "role": {
        "kind": "multi",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str",
        "values": [
          "admin",
          "default"
        ]
      },
      "createdAt": {
        "kind": "date",
        "ops": [
          "after",
          "before",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "lastLoginAt": {
        "kind": "date",
        "ops": [
          "after",
          "before",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "lastSeenAt": {
        "kind": "date",
        "ops": [
          "after",
          "before",
          "between",
          "not_between"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "displayName",
      "lichessUsername",
      "countryCode",
      "createdAt",
      "lastLoginAt",
      "lastSeenAt"
    ],
    "defaultSort": {
      "key": "createdAt",
      "dir": "desc"
    },
    "params": {}
  },
  "adminWaitlist": {
    "name": "adminWaitlist",
    "path": "/admin/waitlist",
    "pathParams": [],
    "search": true,
    "filters": {
      "status": {
        "kind": "multi",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str",
        "values": [
          "joined",
          "whitelisted",
          "pending"
        ]
      },
      "createdAt": {
        "kind": "date",
        "ops": [
          "after",
          "before",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "updatedAt": {
        "kind": "date",
        "ops": [
          "after",
          "before",
          "between",
          "not_between"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "lichessUsername",
      "email",
      "createdAt",
      "updatedAt"
    ],
    "defaultSort": {
      "key": "createdAt",
      "dir": "desc"
    },
    "params": {}
  },
  "adminWhitelist": {
    "name": "adminWhitelist",
    "path": "/admin/whitelist",
    "pathParams": [],
    "search": true,
    "filters": {
      "status": {
        "kind": "multi",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str",
        "values": [
          "registered",
          "pending"
        ]
      },
      "createdAt": {
        "kind": "date",
        "ops": [
          "after",
          "before",
          "between",
          "not_between"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "lichessUsername",
      "createdAt"
    ],
    "defaultSort": {
      "key": "createdAt",
      "dir": "desc"
    },
    "params": {}
  },
  "attemptHistory": {
    "name": "attemptHistory",
    "path": "/training-items/:training_item_id/attempt-history",
    "pathParams": [
      "training_item_id"
    ],
    "search": false,
    "filters": {
      "userId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "scheduleId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "subsetId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "result": {
        "kind": "multi",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str",
        "values": [
          "solved",
          "failed"
        ]
      },
      "runNumber": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "tryNumber": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "timeSpentMs": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "runLabel",
      "timeSpentMs",
      "startedAt"
    ],
    "defaultSort": {
      "key": "startedAt",
      "dir": "desc"
    },
    "params": {}
  },
  "decoyItems": {
    "name": "decoyItems",
    "path": "/sources/decoys/items",
    "pathParams": [],
    "search": false,
    "filters": {
      "opening": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "id"
    ],
    "defaultSort": {
      "key": "id",
      "dir": "asc"
    },
    "params": {}
  },
  "lichessTacticsItems": {
    "name": "lichessTacticsItems",
    "path": "/sources/lichess-tactics/items",
    "pathParams": [],
    "search": false,
    "filters": {
      "rating": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "theme": {
        "kind": "set",
        "ops": [
          "overlaps",
          "superset",
          "subset",
          "disjoint"
        ],
        "valueType": "str"
      },
      "opening": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "rating"
    ],
    "defaultSort": {
      "key": "rating",
      "dir": "asc"
    },
    "params": {}
  },
  "runBoard": {
    "name": "runBoard",
    "path": "/leaderboard",
    "pathParams": [],
    "search": true,
    "filters": {
      "userId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "scheduleId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "status": {
        "kind": "multi",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str",
        "values": [
          "active",
          "completed",
          "aborted"
        ]
      },
      "startedAt": {
        "kind": "date",
        "ops": [
          "after",
          "before",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "avgRating": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "resolvedCount": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "accuracyPct",
      "deltaAccuracyPct",
      "avgRating",
      "avgSolveTimeMs",
      "avgTimeSolvedMs",
      "avgTimeFailedMs",
      "resolvedCount"
    ],
    "defaultSort": {
      "key": "accuracyPct",
      "dir": "desc"
    },
    "params": {
      "trainingId": "int",
      "runIndex": "int"
    }
  },
  "runTrainingItems": {
    "name": "runTrainingItems",
    "path": "/runs/:run_id/training-items",
    "pathParams": [
      "run_id"
    ],
    "search": false,
    "filters": {
      "sourceType": {
        "kind": "multi",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str",
        "values": [
          "LICHESS_TACTIC",
          "SCRAPED_POSITIONAL",
          "DECOY"
        ]
      },
      "positionStatus": {
        "kind": "multi",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str",
        "values": [
          "not_started",
          "in_progress",
          "solved",
          "solved_with_retries",
          "failed"
        ]
      },
      "timeMs": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between",
          "set",
          "not_set"
        ],
        "valueType": "str"
      },
      "rating": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "position"
    ],
    "defaultSort": {
      "key": "position",
      "dir": "asc"
    },
    "params": {}
  },
  "schedules": {
    "name": "schedules",
    "path": "/schedules",
    "pathParams": [],
    "search": true,
    "filters": {
      "userId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "subsetId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "status": {
        "kind": "multi",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str",
        "values": [
          "draft",
          "locked"
        ]
      },
      "date": {
        "kind": "date",
        "ops": [
          "after",
          "before",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "runCount": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "puzzleCount": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "name",
      "subsetPuzzleCount",
      "runCount",
      "totalHours",
      "date"
    ],
    "defaultSort": {
      "key": "date",
      "dir": "desc"
    },
    "params": {
      "locked": "bool"
    }
  },
  "scrapedPositionalItems": {
    "name": "scrapedPositionalItems",
    "path": "/sources/scraped-positional/items",
    "pathParams": [],
    "search": false,
    "filters": {
      "difficulty": {
        "kind": "multi",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int",
        "values": null
      },
      "theme": {
        "kind": "set",
        "ops": [
          "overlaps",
          "superset",
          "subset",
          "disjoint"
        ],
        "valueType": "str"
      },
      "opening": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "id"
    ],
    "defaultSort": {
      "key": "id",
      "dir": "asc"
    },
    "params": {}
  },
  "subsetRuns": {
    "name": "subsetRuns",
    "path": "/subsets/:subset_id/runs",
    "pathParams": [
      "subset_id"
    ],
    "search": true,
    "filters": {
      "userId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "scheduleId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      }
    },
    "sorts": [
      "startedAt"
    ],
    "defaultSort": {
      "key": "startedAt",
      "dir": "desc"
    },
    "params": {}
  },
  "subsetTrainingItems": {
    "name": "subsetTrainingItems",
    "path": "/subsets/:subset_id/training-items",
    "pathParams": [
      "subset_id"
    ],
    "search": false,
    "filters": {
      "sourceType": {
        "kind": "multi",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str",
        "values": [
          "LICHESS_TACTIC",
          "SCRAPED_POSITIONAL",
          "DECOY"
        ]
      },
      "rating": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "position",
      "rating",
      "popularity",
      "nbPlays"
    ],
    "defaultSort": {
      "key": "position",
      "dir": "asc"
    },
    "params": {}
  },
  "subsets": {
    "name": "subsets",
    "path": "/subsets",
    "pathParams": [],
    "search": true,
    "filters": {
      "userId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "status": {
        "kind": "multi",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str",
        "values": [
          "draft",
          "filled",
          "locked"
        ]
      },
      "date": {
        "kind": "date",
        "ops": [
          "after",
          "before",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "puzzleCount": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "name",
      "puzzleCount",
      "date"
    ],
    "defaultSort": {
      "key": "date",
      "dir": "desc"
    },
    "params": {
      "locked": "bool"
    }
  },
  "trainings": {
    "name": "trainings",
    "path": "/training/all",
    "pathParams": [],
    "search": true,
    "filters": {
      "userId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "subsetId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "scheduleId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "status": {
        "kind": "multi",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "str",
        "values": [
          "not_started",
          "active_run_on_track",
          "active_run_ahead",
          "active_run_behind",
          "active_run_overdue",
          "scheduled_break",
          "overdue_to_start_next_run",
          "completed",
          "aborted"
        ]
      },
      "startedAt": {
        "kind": "date",
        "ops": [
          "after",
          "before",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "completedAt": {
        "kind": "date",
        "ops": [
          "after",
          "before",
          "between",
          "not_between",
          "set",
          "not_set"
        ],
        "valueType": "str"
      }
    },
    "sorts": [
      "progress",
      "schedule",
      "subset",
      "startedAt",
      "completedAt"
    ],
    "defaultSort": {
      "key": "startedAt",
      "dir": "desc"
    },
    "params": {
      "tz": "str"
    }
  },
  "weeklyBoard": {
    "name": "weeklyBoard",
    "path": "/leaderboard/weekly",
    "pathParams": [],
    "search": true,
    "filters": {
      "userId": {
        "kind": "entity",
        "ops": [
          "is",
          "is_not"
        ],
        "valueType": "int"
      },
      "puzzles": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "avgRating": {
        "kind": "range",
        "ops": [
          "is",
          "is_not",
          "gt",
          "gte",
          "lt",
          "lte",
          "between",
          "not_between"
        ],
        "valueType": "str"
      },
      "scheduleIds": {
        "kind": "set",
        "ops": [
          "overlaps",
          "superset",
          "subset",
          "disjoint"
        ],
        "valueType": "int"
      }
    },
    "sorts": [
      "puzzlesAttempted",
      "lichessTacticPct",
      "scrapedPositionalPct",
      "decoyPct",
      "avgRating",
      "avgAccuracyPct",
      "avgSolveTimeMs"
    ],
    "defaultSort": {
      "key": "puzzlesAttempted",
      "dir": "desc"
    },
    "params": {}
  }
} as const

export type TableContracts = typeof tableContracts
export type TableContractName = keyof TableContracts
