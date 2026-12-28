export class RunTokenResponseDto {
  token: string;
  expiresAt: string;

  constructor(token: string, expiresAt: Date) {
    this.token = token;
    this.expiresAt = expiresAt.toISOString();
  }
}
