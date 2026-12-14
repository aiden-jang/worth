# Activity and workouts

Open these editable references at **1440 × 900** and **390 × 780** with the repository dependencies installed. They use the app’s type, colors and responsive styles. Each link opens a fixed moment in the same synthetic visit.

| Screen                                     | What to compare                                                                                                                                                                               |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Overview](index.html?screen=home)         | The active visit, illustrated pass, seven-day strip and three recent rows. Resume comes first. Filters only affect past activity.                                                             |
| [Routines](index.html?screen=routines)     | Choose an illustrated lineup and review the order, targets and rest duration. Starting a visit snapshots the plan. Subsequent routine edits leave that visit intact.                          |
| [Active workout](index.html?screen=active) | Progress counts saved entries. The next unlogged, unskipped exercise gets the primary action. The rest dial becomes a compact sticky control on phones.                                       |
| [Set logging](index.html?screen=sets)      | Each input row sits beside its previous set. The example follows an explicit copy. Confirm before replacing draft values. Blank weight means bodyweight. Preserve zero, lb and kg separately. |
| [Finish recap](index.html?screen=finish)   | The example shows a completed visit. After confirmation, count only saved entries and individual sets. Keep incomplete rep counts explicit. Compare records at the same weight and unit.      |
| [Progress](index.html?screen=progress)     | Four or twelve seven-day periods ending today count finished visits. Each point represents a saved exercise entry. Keep same-day visits separate and show exact set history.                  |

The reference rail switches scenes. The examples use simplified silhouettes and an inline set editor so the composition is easy to inspect. Production uses the shared archive navigation, [illustrated equipment and medal](../../../../src/components/TrainingArt.tsx) and a scrolling native dialog that preserves drafts. The live timer shares its deadline across exercise and visit views. Settings, skip and restore, edit, history and optional details remain available in the app.

For empty, non-workout and filtered lists, preserve direct Add activity, ungrouped records and access to search. Keep saved names and notes intact. See the [build contract](../../BUILD-CONTRACT.md) and [quality checks](../../../../docs/QUALITY.md).
