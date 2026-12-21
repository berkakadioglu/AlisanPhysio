/** The texts Alişan copies into WhatsApp so a client can sign in, in the client's language. */
import { CLIENT_LINK_ORIGIN } from "@/lib/brand";
import { clientAddressUrl } from "@/lib/client-address";
import { t, type Lang } from "@/lib/i18n";

export interface SignInMessageInput {
  /** The client's language. */
  lang: Lang;
  fullName: string | null;
  /** Null before migration 0024: the email is the name to sign in with. */
  username: string | null;
  email: string;
  /** The server that is running, while developing. */
  localOrigin?: string | null;
}

/** The client's page without a month: it always opens the current one. */
export function signInLink({ lang, username, localOrigin }: SignInMessageInput): string {
  if (username) return clientAddressUrl(username, null, lang, localOrigin);
  return `${process.env.NODE_ENV === "production" || !localOrigin ? CLIENT_LINK_ORIGIN : localOrigin}/login`;
}

function hello({ lang, fullName }: SignInMessageInput): string {
  const first = (fullName ?? "").trim().split(/\s+/)[0];
  return first ? `${t(lang, "share.msg.hi")} ${first}` : t(lang, "share.msg.hi");
}

const nameLine = (input: SignInMessageInput) =>
  input.username
    ? t(input.lang, "signin.msg.username", { username: input.username })
    : t(input.lang, "signin.msg.email", { email: input.email });

/** First message: only the link. The password goes separately. */
export function linkMessage(input: SignInMessageInput): string {
  return t(input.lang, "signin.msg.link", { hello: hello(input), link: signInLink(input) });
}

/** Second message: username and password, shown to Alişan this once. */
export function accountMessage(input: SignInMessageInput & { password: string }): string {
  return `${nameLine(input)}\n${t(input.lang, "signin.msg.password", { password: input.password })}\n${t(input.lang, "signin.msg.once")}`;
}

/** Later, without the password: link and username. */
export function reminderMessage(input: SignInMessageInput): string {
  return `${t(input.lang, "signin.msg.reminder", { hello: hello(input), link: signInLink(input) })}\n${nameLine(input)}`;
}
