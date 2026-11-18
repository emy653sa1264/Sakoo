i add another featues, check plz:

<pasted_content id="9305">
```json
{
  "id": "automated_competition_engine",
  "title": "موتور هوشمند دسته‌بندی و تولید خودکار جداول مسابقات",
  "priority": "P2",
  "description": "سیستم باید بدون نیاز به دسته‌بندی و جدول‌بندی دستی توسط ادمین، بر اساس اطلاعات ورزشکاران، قوانین مسابقه و ساختار اوزان، گروه‌بندی و جدول رقابت‌ها را به‌صورت خودکار تولید و به‌روزرسانی کند.",

  "automation_pipeline": {

    "step_1_auto_categorization": {
      "title": "دسته‌بندی خودکار ورزشکاران",
      "description": "پس از ثبت‌نام و تأیید اطلاعات ورزشکار، سیستم به‌صورت خودکار او را در گروه مناسب قرار دهد.",
      "input_fields": [
        "athlete_id",
        "age_or_date_of_birth",
        "gender",
        "actual_weight",
        "sport_category",
        "skill_level",
        "club_id"
      ],
      "grouping_rules": [
        "Age Group",
        "Gender",
        "Weight Category",
        "Skill Level",
        "Sport-Specific Rules"
      ],
      "example": {
        "age_group": "Under 18",
        "gender": "Male",
        "weight": 58,
        "weight_category": "Under 60 kg",
        "result": "Automatically assign athlete to the corresponding competition group"
      }
    },

    "step_2_automatic_bracket_generation": {
      "title": "تولید خودکار جدول مسابقات",
      "description": "پس از پایان مهلت ثبت‌نام و تأیید شرکت‌کنندگان، سیستم بر اساس مدل مسابقه و تعداد ورزشکاران، جدول رقابت‌ها را تولید کند.",
      "supported_formats": {

        "single_elimination": {
          "description": "تولید جدول حذفی بر اساس تعداد شرکت‌کنندگان.",
          "features": [
            "Calculate the next power of two",
            "Calculate the required BYE positions",
            "Generate tournament rounds",
            "Assign athletes to initial matches",
            "Advance winners automatically",
            "Generate final and championship matches"
          ],
          "example": {
            "athletes": 13,
            "bracket_capacity": 16,
            "bye_positions": 3,
            "result": "Automatically generate a 16-position elimination bracket"
          }
        },

        "round_robin": {
          "description": "تولید خودکار جدول دوره‌ای و برنامه مسابقات.",
          "features": [
            "Calculate the required rounds",
            "Generate match schedules",
            "Support odd and even participant counts",
            "Avoid duplicate match pairings",
            "Calculate standings automatically"
          ]
        },

        "group_stage": {
          "description": "تقسیم شرکت‌کنندگان به گروه‌های مختلف و تولید برنامه مسابقات هر گروه.",
          "features": [
            "Configure group count",
            "Automatically distribute athletes",
            "Generate group schedules",
            "Calculate group standings",
            "Advance qualified athletes to knockout stages"
          ]
        },

        "double_elimination": {
          "description": "پشتیبانی از جدول حذفی دوگانه.",
          "features": [
            "Winners bracket",
            "Losers bracket",
            "Automatic elimination tracking",
            "Grand final generation"
          ]
        }
      }
    },

    "step_3_real_time_updates": {
      "title": "به‌روزرسانی خودکار نتایج",
      "description": "پس از ثبت و تأیید نتیجه توسط داور، جدول مسابقات و وضعیت شرکت‌کنندگان به‌صورت خودکار به‌روزرسانی شود.",
      "features": [
        "Automatically advance winners to the next round",
        "Update league points and rankings",
        "Calculate wins, losses and draws",
        "Calculate technical points and point differences",
        "Apply sport-specific tie-breaking rules",
        "Update tournament brackets",
        "Publish approved results",
        "Maintain complete result history"
      ],
      "important_rule": "Only validated referee results may trigger official bracket advancement and final standings updates."
    }
  },

  "weight_category_engine": {
    "title": "موتور مدیریت هوشمند اوزان",
    "description": "سیستم باید از ساختارهای مختلف دسته‌بندی وزنی پشتیبانی کند و انتخاب مدل مناسب را به مدیریت مسابقه بسپارد.",

    "supported_models": {

      "fixed_weight_classes": {
        "title": "اوزان ثابت",
        "description": "مناسب رشته‌هایی مانند تکواندو و بوکس که دسته‌بندی استاندارد وزنی دارند.",
        "configuration_fields": [
          "category_name",
          "maximum_weight",
          "sport_category",
          "gender",
          "age_group"
        ],
        "behavior": "Athletes must be assigned to the official configured weight class based on the competition rules. Do not automatically assign an athlete to the nearest weight class if that could violate eligibility rules."
      },

      "weight_range_classes": {
        "title": "بازه‌های وزنی",
        "description": "مناسب مسابقات محلی و رویدادهایی با تعداد شرکت‌کننده محدود.",
        "configuration_fields": [
          "category_name",
          "min_weight",
          "max_weight",
          "gender",
          "age_group"
        ],
        "behavior": "Automatically assign athletes whose verified weight falls within the configured range."
      },

      "dynamic_weight_classes": {
        "title": "اوزان پویا و قابل تنظیم",
        "description": "امکان تعریف اوزان اختصاصی برای هر مسابقه، سال یا فدراسیون.",
        "configuration_fields": [
          "category_name",
          "min_weight",
          "max_weight",
          "sport_category",
          "gender",
          "age_group",
          "season",
          "federation_rules_version"
        ],
        "behavior": "Competition administrators can define and update weight categories for each event without code changes."
      },

      "open_weight_classes": {
        "title": "وزن آزاد",
        "description": "ایجاد دسته‌بندی بدون سقف وزنی مشخص یا با حداقل وزن تعیین‌شده.",
        "configuration_fields": [
          "category_name",
          "min_weight",
          "max_weight_optional",
          "gender",
          "age_group"
        ],
        "behavior": "Assign eligible athletes to the open-weight category according to the competition's configured rules."
      }
    }
  },

  "database_design": {

    "suggested_entities": {

      "weight_categories": {
        "description": "ذخیره ساختار اوزان و دسته‌بندی‌های مربوط به هر رشته و مسابقه.",
        "fields": [
          "id",
          "competition_id",
          "sport_category_id",
          "category_name",
          "min_weight",
          "max_weight",
          "gender",
          "age_group",
          "weight_model",
          "season",
          "rules_version",
          "is_active",
          "created_at",
          "updated_at"
        ]
      },

      "athlete_competition_groups": {
        "description": "ذخیره گروهی که هر ورزشکار در آن قرار گرفته است.",
        "fields": [
          "id",
          "competition_id",
          "athlete_id",
          "weight_category_id",
          "age_group",
          "gender",
          "skill_level",
          "verification_status",
          "assignment_status",
          "assigned_at"
        ]
      },

      "tournament_brackets": {
        "fields": [
          "id",
          "competition_id",
          "group_id",
          "format",
          "bracket_data",
          "generation_version",
          "status",
          "generated_at"
        ]
      },

      "tournament_matches": {
        "fields": [
          "id",
          "bracket_id",
          "round_number",
          "match_number",
          "athlete_one_id",
          "athlete_two_id",
          "winner_id",
          "score_one",
          "score_two",
          "match_status",
          "referee_id",
          "result_validation_status"
        ]
      }
    },

    "database_constraints": [
      "Prevent duplicate athlete assignments within the same competition group.",
      "Validate minimum and maximum weight boundaries.",
      "Support open-ended weight categories.",
      "Prevent overlapping weight ranges within the same applicable competition scope unless explicitly allowed.",
      "Maintain historical category and bracket versions.",
      "Keep approved competition results immutable except through an authorized correction workflow."
    ]
  },

  "admin_configuration": {
    "title": "تنظیمات تولید خودکار مسابقات",
    "description": "مدیر مسابقه بتواند قوانین تولید جدول را از طریق پنل مدیریت تنظیم کند.",
    "settings": [
      "Enable or disable automatic categorization",
      "Select weight category model",
      "Configure age groups",
      "Configure gender categories",
      "Configure weight ranges",
      "Select tournament format",
      "Configure group sizes",
      "Configure BYE distribution",
      "Configure scoring rules",
      "Configure tie-breaking priorities",
      "Set registration closing time",
      "Set bracket generation timing",
      "Enable or disable automatic result publication"
    ],
    "manual_controls": [
      "Preview generated categories",
      "Preview tournament brackets",
      "Approve initial bracket generation",
      "Regenerate brackets before the competition starts",
      "Correct athlete data with audit logging"
    ],
    "important_rule": "The administrator configures the rules and validates the generated structure; the system performs athlete grouping, bracket generation, match scheduling and ranking calculations automatically."
  },

  "tie_breaking_configuration": {
    "description": "معیارهای تعیین رتبه در صورت تساوی باید برای هر رشته قابل تنظیم باشند.",
    "possible_criteria": [
      "Total points",
      "Head-to-head result",
      "Point difference",
      "Technical points",
      "Wins",
      "Sport-specific criteria"
    ],
    "rule": "Apply tie-breaking criteria in the exact priority order configured for the competition. Do not assume that the same scoring rules apply to every sport."
  },

  "integrity_and_validation": {
    "requirements": [
      "Validate athlete age and eligibility.",
      "Validate weight data and measurement units.",
      "Support verified weigh-in data where required.",
      "Do not assign athletes to invalid categories.",
      "Do not generate official brackets while registration data is incomplete.",
      "Prevent duplicate matches.",
      "Prevent a match winner from advancing more than once.",
      "Use database transactions for result validation and bracket advancement.",
      "Record every bracket generation and regeneration.",
      "Prevent automatic regeneration from overwriting completed matches.",
      "Require authorized approval for changes after competition commencement."
    ]
  },

  "acceptance_criteria": [
    "Athletes are automatically categorized using verified profile and competition data.",
    "The system supports all four weight category models.",
    "Administrators can configure weight classes without changing source code.",
    "The system generates knockout brackets automatically.",
    "BYE positions are calculated correctly.",
    "The system generates round-robin schedules without duplicate pairings.",
    "Group-stage competitions can automatically advance qualified athletes.",
    "Validated referee results update brackets and rankings.",
    "Sport-specific tie-breaking rules are respected.",
    "All generated tables and category assignments are traceable and auditable.",
    "Manual ranking and manual athlete-by-athlete bracket assignment are not required."
  ],

  "implementation_instruction": "Integrate this engine into the future Competition Management module. In the current release, keep the competition frontend as Coming Soon and do not activate the full competition engine. Design the database and architecture for future implementation without building unused production functionality prematurely."
}
```
</pasted_content id="9305">
