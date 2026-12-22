import { useEffect, useState } from "react";

// 翌日の便が表示されることがあるため、運行変更の前日から案内する。
const NOTICE_START = Date.parse("2026-12-28T00:00:00+09:00");
const NOTICE_END = Date.parse("2027-01-04T00:00:00+09:00");

function isNoticeVisible(now: number): boolean {
	return now >= NOTICE_START && now < NOTICE_END;
}

/** GTFS に反映されていない年末年始の運行変更を案内する。 */
export function HolidayServiceNotice() {
	const [visible, setVisible] = useState(() => isNoticeVisible(Date.now()));

	useEffect(() => {
		let timer: number | undefined;
		const refresh = () => {
			window.clearTimeout(timer);
			const now = Date.now();
			setVisible(isNoticeVisible(now));

			const next = now < NOTICE_START ? NOTICE_START : NOTICE_END;
			if (now < next) {
				// 24 日より長い遅延はブラウザの setTimeout の上限を超える。
				timer = window.setTimeout(refresh, Math.min(next - now, 2_147_483_647));
			}
		};

		refresh();
		document.addEventListener("visibilitychange", refresh);
		return () => {
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, []);

	if (!visible) return null;

	return (
		<section
			aria-labelledby="holiday-service-heading"
			className="alert alert-warning"
		>
			<div>
				<h2 id="holiday-service-heading" className="font-bold">
					年末年始の運行案内
				</h2>
				<p>
					年末年始の運休や臨時便が、このアプリの時刻表示や通知に反映されていない場合があります。ご乗車前に各社の公式案内をご確認ください。
				</p>
				<ul className="list-disc pl-5">
					<li>
						<a
							className="link"
							href="https://dohokubus.blogspot.com/2026/12/2026.html"
						>
							道北バスの年末年始の運行案内
						</a>
					</li>
					<li>
						<a
							className="link"
							href="https://www.asahikawa-denkikidou.jp/manage/wp-content/uploads/2026/12/shougatu_info_R8-9.pdf"
						>
							旭川電気軌道の年末年始の運行案内（PDF）
						</a>
						{"（"}
						<a
							className="link"
							href="https://www.asahikawa-denkikidou.jp/manage/wp-content/uploads/2026/12/42special_2027.01.02.pdf"
						>
							1月2日の旭山動物園急行線の特別ダイヤ（PDF）
						</a>
						{"）"}
					</li>
					<li>
						<a
							className="link"
							href="https://note.com/furanotourism/n/nd260d20d3519"
						>
							ふらのバス御料線：1月1日運休（ふらの観光協会の案内）
						</a>
					</li>
				</ul>
			</div>
		</section>
	);
}
