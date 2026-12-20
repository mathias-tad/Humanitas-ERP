import type { FormQuestion } from "./question-types";
import { Badge } from "@/components/ui/badge";
import { Calculator, AlertCircle } from "lucide-react";

interface ScoringPanelProps {
    questions: FormQuestion[];
}

export function ScoringPanel({ questions }: ScoringPanelProps) {
    const scoredQuestions = questions.filter(
        (q) => q.rubric && q.rubric.scoring_type !== "manual" && q.rubric.max_score > 0
    );

    const totalMaxScore = scoredQuestions.reduce(
        (acc, q) => acc + (q.rubric?.max_score || 0),
        0
    );

    if (scoredQuestions.length === 0) {
        return (
            <div className="p-4 border rounded-md bg-muted/20 text-sm text-center">
                <Calculator className="h-6 w-6 text-muted-foreground mx-auto mb-2 opacity-50" />
                <p className="font-medium text-muted-foreground">No Auto-Scoring Configured</p>
                <p className="text-muted-foreground mt-1">
                    Add Multi-Choice or Dropdown questions and enable auto-scoring to see a summary here.
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="p-4 bg-primary/10 border border-primary/20 rounded-lg flex items-center justify-between">
                <div>
                    <h3 className="font-bold text-primary flex items-center gap-2">
                        <Calculator className="h-4 w-4 text-primary" />
                        Total Possible Score
                    </h3>
                    <p className="text-xs text-primary mt-1">Based on {scoredQuestions.length} auto-scored question{scoredQuestions.length !== 1 ? 's' : ''}</p>
                </div>
                <div className="text-3xl font-black text-primary">
                    {totalMaxScore} <span className="text-sm font-semibold text-primary/80">pts</span>
                </div>
            </div>

            <div className="border rounded-md divide-y divide-border bg-card shadow-sm overflow-hidden">
                <div className="bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground flex justify-between">
                    <span>Question</span>
                    <span>Max Score</span>
                </div>
                {scoredQuestions.map((q) => (
                    <div key={q.id} className="p-3 flex items-start justify-between gap-4 hover:bg-muted/50 transition-colors">
                        <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground truncate">{q.label || "Untitled Question"}</p>
                            <p className="text-xs text-muted-foreground mt-0.5 capitalize">{q.type.replace('_', ' ')}</p>
                        </div>
                        <Badge variant="secondary" className="bg-primary/10 text-primary hover:bg-primary/10 font-semibold shrink-0">
                            +{q.rubric?.max_score}
                        </Badge>
                    </div>
                ))}
            </div>

            <div className="flex bg-warning-surface rounded-md p-3 text-sm text-warning-foreground border border-warning/30">
                <AlertCircle className="h-4 w-4 text-warning-foreground mr-2 flex-shrink-0 mt-0.5" />
                <p>Manual-scored questions (like paragraphs or file uploads) are not included in this automatic total and must be graded by recruiters later.</p>
            </div>
        </div>
    );
}
