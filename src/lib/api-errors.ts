export class ApiHttpError extends Error {
  readonly status: number;
  readonly publicMessage: string;

  constructor(status: number, publicMessage: string) {
    super(publicMessage);
    this.name = "ApiHttpError";
    this.status = status;
    this.publicMessage = publicMessage;
  }
}
