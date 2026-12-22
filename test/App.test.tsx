import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findA11yViolations } from "./a11y";

vi.mock("../src/hooks/useDatabase", () => ({
	useDatabase: vi.fn(),
}));

vi.mock("../src/hooks/useRoutes", () => ({
	useRoutes: vi.fn(),
}));

vi.mock("../src/hooks/useDepartures", () => ({
	useDepartures: vi.fn(),
}));

import { useDatabase } from "../src/hooks/useDatabase";
import { useDepartures } from "../src/hooks/useDepartures";
import { useRoutes } from "../src/hooks/useRoutes";

const mockUseDatabase = vi.mocked(useDatabase);
const mockUseRoutes = vi.mocked(useRoutes);
const mockUseDepartures = vi.mocked(useDepartures);

// DepartureBoard, RouteRegistration, MapView, ExpiryWarning は DB を必要とするためモック
vi.mock("../src/components/DepartureBoard", () => ({
	DepartureBoard: () => <div data-testid="departure-board" />,
}));

vi.mock("../src/components/RouteRegistration", () => ({
	RouteRegistration: () => <div data-testid="route-registration" />,
}));

let capturedMapRoutes: unknown[] = [];
vi.mock("../src/components/MapView", () => ({
	MapView: (props: { routes: unknown[] }) => {
		capturedMapRoutes = props.routes;
		return <div data-testid="map-view" />;
	},
}));

vi.mock("../src/components/ExpiryWarning", () => ({
	ExpiryWarning: () => <div data-testid="expiry-warning" />,
}));

vi.mock("../src/lib/data-expiry", () => ({
	getDataExpiry: vi.fn(() => null),
}));

import App from "../src/App";

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.useRealTimers();
	capturedMapRoutes = [];
});

function setupDefaultMocks(
	overrides: {
		db?: ReturnType<typeof useDatabase>;
		routes?: ReturnType<typeof useRoutes>;
		departures?: ReturnType<typeof useDepartures>;
	} = {},
) {
	mockUseDatabase.mockReturnValue(
		overrides.db ?? { db: null, error: null, loading: true },
	);
	mockUseRoutes.mockReturnValue(
		overrides.routes ?? {
			routes: [],
			loading: true,
			error: null,
			add: vi.fn(),
			update: vi.fn(),
			remove: vi.fn(),
			reload: vi.fn(),
		},
	);
	mockUseDepartures.mockReturnValue(
		overrides.departures ?? {
			groups: [],
			lastUpdated: null,
			error: null,
		},
	);
}

describe("App", () => {
	it("タイトルが表示される", () => {
		setupDefaultMocks();
		render(<App />);
		expect(screen.getByText("旭川バス発車案内")).toBeInTheDocument();
	});

	it("データ読み込み中はローディング表示される", () => {
		setupDefaultMocks();
		render(<App />);
		expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
		expect(screen.queryByTestId("departure-board")).not.toBeInTheDocument();
	});

	it("データベースエラー時にエラーメッセージが表示される", () => {
		setupDefaultMocks({
			db: {
				db: null,
				error: new Error("DB load failed"),
				loading: false,
			},
			routes: {
				routes: [],
				loading: false,
				error: null,
				add: vi.fn(),
				update: vi.fn(),
				remove: vi.fn(),
				reload: vi.fn(),
			},
		});
		render(<App />);
		expect(screen.getByText(/DB load failed/)).toBeInTheDocument();
	});

	it.each([
		["2026-12-27T14:59:59.999Z", false],
		["2026-12-27T15:00:00.000Z", true],
		["2027-01-03T14:59:59.999Z", true],
		["2027-01-03T15:00:00.000Z", false],
	])("日本時間の表示期間を判定する（%s）", (time, visible) => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(time));
		setupDefaultMocks();
		render(<App />);
		expect(
			Boolean(screen.queryByRole("heading", { name: "年末年始の運行案内" })),
		).toBe(visible);
	});

	it("タブを開いたままでも表示期間の開始・終了が反映される", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-12-27T14:59:59.999Z"));
		setupDefaultMocks();
		render(<App />);
		const heading = () =>
			screen.queryByRole("heading", { name: "年末年始の運行案内" });
		expect(heading()).not.toBeInTheDocument();
		act(() => vi.advanceTimersByTime(1));
		expect(heading()).toBeInTheDocument();
		act(() => vi.advanceTimersByTime(7 * 24 * 60 * 60 * 1000));
		expect(heading()).not.toBeInTheDocument();
	});

	it("データ読み込みに失敗しても各社の公式案内を開ける", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2027-01-02T00:00:00Z"));
		setupDefaultMocks({
			db: { db: null, error: new Error("DB load failed"), loading: false },
		});
		render(<App />);
		expect(screen.getByRole("alert")).toHaveTextContent("DB load failed");
		expect(
			screen.getByRole("link", { name: "道北バスの年末年始の運行案内" }),
		).toHaveAttribute(
			"href",
			"https://dohokubus.blogspot.com/2026/12/2026.html",
		);
		expect(
			screen.getByRole("link", {
				name: "旭川電気軌道の年末年始の運行案内（PDF）",
			}),
		).toHaveAttribute(
			"href",
			"https://www.asahikawa-denkikidou.jp/manage/wp-content/uploads/2026/12/shougatu_info_R8-9.pdf",
		);
		expect(
			screen.getByRole("link", {
				name: "1月2日の旭山動物園急行線の特別ダイヤ（PDF）",
			}),
		).toHaveAttribute(
			"href",
			"https://www.asahikawa-denkikidou.jp/manage/wp-content/uploads/2026/12/42special_2027.01.02.pdf",
		);
		expect(
			screen.getByRole("link", {
				name: "ふらのバス御料線：1月1日運休（ふらの観光協会の案内）",
			}),
		).toHaveAttribute("href", "https://note.com/furanotourism/n/nd260d20d3519");
	});

	it("経路データエラー時にエラーメッセージが表示される", () => {
		setupDefaultMocks({
			db: {
				db: {} as ReturnType<typeof useDatabase>["db"],
				error: null,
				loading: false,
			},
			routes: {
				routes: [],
				loading: false,
				error: new Error("IndexedDB not available"),
				add: vi.fn(),
				update: vi.fn(),
				remove: vi.fn(),
				reload: vi.fn(),
			},
		});
		render(<App />);
		expect(screen.getByText(/IndexedDB not available/)).toBeInTheDocument();
		expect(screen.queryByTestId("departure-board")).not.toBeInTheDocument();
	});

	it("読み込み完了後に発車案内と経路登録が表示される", () => {
		setupDefaultMocks({
			db: {
				db: {} as ReturnType<typeof useDatabase>["db"],
				error: null,
				loading: false,
			},
			routes: {
				routes: [],
				loading: false,
				error: null,
				add: vi.fn(),
				update: vi.fn(),
				remove: vi.fn(),
				reload: vi.fn(),
			},
		});
		render(<App />);
		expect(screen.getByTestId("departure-board")).toBeInTheDocument();
		expect(screen.getByTestId("route-registration")).toBeInTheDocument();
	});

	it("読み込み完了後のページ構造に axe-core の違反が無い（region 有効）", async () => {
		// 部品はモックだが，header / main / footer とトーストの置き場所は本物である．
		// ランドマークの構造だけを見るため pageLevel で region を有効にする．
		setupDefaultMocks({
			db: {
				db: {} as ReturnType<typeof useDatabase>["db"],
				error: null,
				loading: false,
			},
			routes: {
				routes: [],
				loading: false,
				error: null,
				add: vi.fn(),
				update: vi.fn(),
				remove: vi.fn(),
				reload: vi.fn(),
			},
		});
		render(<App />);
		await expect(
			findA11yViolations(document.body, { pageLevel: true }),
		).resolves.toEqual([]);
	});

	it("読み込み完了後に有効期限警告が表示される", () => {
		setupDefaultMocks({
			db: {
				db: {} as ReturnType<typeof useDatabase>["db"],
				error: null,
				loading: false,
			},
			routes: {
				routes: [],
				loading: false,
				error: null,
				add: vi.fn(),
				update: vi.fn(),
				remove: vi.fn(),
				reload: vi.fn(),
			},
		});
		render(<App />);
		expect(screen.getByTestId("expiry-warning")).toBeInTheDocument();
	});

	it("発車データがある場合に地図が表示される", () => {
		setupDefaultMocks({
			db: {
				db: {} as ReturnType<typeof useDatabase>["db"],
				error: null,
				loading: false,
			},
			routes: {
				routes: [],
				loading: false,
				error: null,
				add: vi.fn(),
				update: vi.fn(),
				remove: vi.fn(),
				reload: vi.fn(),
			},
			departures: {
				groups: [
					{
						toStopId: "stop1",
						toStopName: "テスト停留所",
						departures: [
							{
								tripId: "trip1",
								routeId: "route1",
								routeName: "テスト路線",
								headsign: "テスト行き",
								departureTime: "08:00:00",
								arrivalTime: "08:30:00",
								fromStopId: "from1",
								toStopId: "stop1",
								fare: null,
								shapeId: null,
							},
						],
					},
				],
				lastUpdated: new Date(),
				error: null,
			},
		});
		render(<App />);
		expect(screen.getByText("経路マップ")).toBeInTheDocument();
		expect(screen.getByTestId("map-view")).toBeInTheDocument();
	});

	it("同一 tripId でも異なるバス停の経路は両方マップに渡される", () => {
		setupDefaultMocks({
			db: {
				db: {} as ReturnType<typeof useDatabase>["db"],
				error: null,
				loading: false,
			},
			routes: {
				routes: [],
				loading: false,
				error: null,
				add: vi.fn(),
				update: vi.fn(),
				remove: vi.fn(),
				reload: vi.fn(),
			},
			departures: {
				groups: [
					{
						toStopId: "stop1",
						toStopName: "停留所A",
						departures: [
							{
								tripId: "trip1",
								routeId: "route1",
								routeName: "路線1",
								headsign: "行き先A",
								departureTime: "08:00:00",
								arrivalTime: "08:30:00",
								fromStopId: "from1",
								toStopId: "stop1",
								fare: null,
								shapeId: null,
							},
						],
					},
					{
						toStopId: "stop2",
						toStopName: "停留所B",
						departures: [
							{
								tripId: "trip1",
								routeId: "route1",
								routeName: "路線1",
								headsign: "行き先B",
								departureTime: "08:00:00",
								arrivalTime: "08:45:00",
								fromStopId: "from1",
								toStopId: "stop2",
								fare: null,
								shapeId: null,
							},
						],
					},
				],
				lastUpdated: new Date(),
				error: null,
			},
		});
		render(<App />);
		expect(capturedMapRoutes).toHaveLength(2);
	});

	it("フッターにコピーライトが表示される", () => {
		setupDefaultMocks();
		render(<App />);
		expect(screen.getByText(/© 2026 Shota Nishihara/)).toBeInTheDocument();
	});

	it("フッターにGitHubリポジトリリンクが表示される", () => {
		setupDefaultMocks();
		render(<App />);
		const links = screen
			.getAllByRole("link")
			.filter((el) => el.textContent === "GitHub");
		expect(links).toHaveLength(1);
		expect(links[0]).toHaveAttribute(
			"href",
			"https://github.com/tomio2480/asahikawa-bus-departure",
		);
	});

	it("発車データがない場合は地図が表示されない", () => {
		setupDefaultMocks({
			db: {
				db: {} as ReturnType<typeof useDatabase>["db"],
				error: null,
				loading: false,
			},
			routes: {
				routes: [],
				loading: false,
				error: null,
				add: vi.fn(),
				update: vi.fn(),
				remove: vi.fn(),
				reload: vi.fn(),
			},
			departures: {
				groups: [],
				lastUpdated: new Date(),
				error: null,
			},
		});
		render(<App />);
		expect(screen.queryByText("経路マップ")).not.toBeInTheDocument();
		expect(screen.queryByTestId("map-view")).not.toBeInTheDocument();
	});
});
