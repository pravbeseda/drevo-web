export interface MemberDto {
    /** `users.id`. */
    readonly id: number;
    /** Null for an account without a name. */
    readonly name: string | null;
}
