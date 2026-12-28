import { memberRows } from "../../lib/rows.ts";
import { share, SITE_NAME } from "../../lib/site.ts";
import List from "../list.tsx";

export const metadata = share(`国会議員一覧 | ${SITE_NAME}`, "衆議院と参議院の現職議員を、氏名・政党・選挙区で検索できます。世襲・地盤の表示と、出典付きの活動記録があります。", "/members/");

export default function Page() {
  return <List rows={memberRows()} />;
}
