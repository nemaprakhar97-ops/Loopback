export type Stage = "Applied" | "Screening" | "Interviewing" | "Assignment" | "Offer" | "Rejected" | "Withdrawn";
export type Channel = "Email" | "WhatsApp" | "LinkedIn" | "Referral" | "Job portal" | "Other";
export interface JournalEvent { id: string; date: string; title: string; detail: string }
export interface Interview {
 source?:string; interviewed?:boolean; offered?:boolean; timeLog?:{activity:string;date:string;minutes:number}[];
  id: string; company: string; role: string; stage: Stage; coordinator: string;
  linkedinUrl: string; agency: string; channel: Channel; appliedDate: string;
  lastContact: string; nextUpdate: string; notes: string; events: JournalEvent[];
  isDemo?: boolean; createdAt?: string; updatedAt?: string;
}
export interface ExperienceReview {
  id: string; processId: string; company: string; role: string; coordinator: string;
  linkedinUrl: string; agency: string; channel: Channel; period: string;
  rating: number; promised: "yes" | "no"; onTime: "yes" | "no" | "not-applicable";
  closure: "yes" | "no" | "ongoing"; feedback: "Actionable" | "Generic" | "None" | "Not requested";
  outcome: Stage; title: string; comment: string; isDemo: boolean;
  evidence: "Self-reported"; createdAt: string; mine?: boolean;
}
export interface Session { signedIn: boolean; name: string; email?: string; userId?: string; isModerator?: boolean }
export const STAGES: Stage[] = ["Applied", "Screening", "Interviewing", "Assignment", "Offer", "Rejected", "Withdrawn"];
export const CHANNELS: Channel[] = ["Email", "WhatsApp", "LinkedIn", "Referral", "Job portal", "Other"];
export const CLOSED_STAGES: Stage[] = ["Offer", "Rejected", "Withdrawn"];
