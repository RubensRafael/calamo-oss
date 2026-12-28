export class ConfirmableResponseDto<T> {
  readonly requiresConfirmation: boolean;
  readonly token: string | null;
  readonly warnings: string[];
  readonly data: T | null;

  private constructor(params: {
    requiresConfirmation: boolean;
    token: string | null;
    warnings: string[];
    data: T | null;
  }) {
    this.requiresConfirmation = params.requiresConfirmation;
    this.token = params.token;
    this.warnings = params.warnings;
    this.data = params.data;
  }

  static confirm<T>(token: string, warnings: string[]): ConfirmableResponseDto<T> {
    return new ConfirmableResponseDto<T>({
      requiresConfirmation: true,
      token,
      warnings,
      data: null,
    });
  }

  static ok<T>(data: T): ConfirmableResponseDto<T> {
    return new ConfirmableResponseDto<T>({
      requiresConfirmation: false,
      token: null,
      warnings: [],
      data,
    });
  }
}
