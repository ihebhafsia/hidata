"""Known-result tests for proactive deterministic insights."""

from hidata_analytics.insights import InsightsRequest, analyze_insights


def test_discovers_changes_anomalies_concentration_correlation_and_forecast() -> None:
    data = (
        b"date,region,revenue,customers\n"
        b"2025-01-01,North,10,1\n2025-02-01,North,11,2\n"
        b"2025-03-01,South,12,3\n2025-04-01,North,13,4\n"
        b"2025-05-01,North,14,5\n2025-06-01,North,15,6\n"
        b"2025-07-01,North,16,7\n2025-08-01,North,100,8\n"
    )
    result = analyze_insights(
        data,
        InsightsRequest(
            date_column="date",
            metric_columns=["revenue", "customers"],
            category_column="region",
        ),
    )
    changes = [item for item in result["insights"] if item["kind"] == "PERIOD_CHANGE"]
    concentration = [item for item in result["insights"] if item["kind"] == "CONCENTRATION"]
    assert changes[0]["evidence"]["percentage_change"] == 525.0
    assert concentration[0]["evidence"]["category"] == "North"
    assert result["anomalies"][0]["kind"] == "SPIKE"
    assert len(result["forecasts"]) == 2
    assert result["forecasts"][0]["disclaimer"].endswith("not facts.")
    assert result["relationships"][0]["correlation"] > 0
    assert all(0 <= item["rank_score"] <= 100 for item in result["insights"])


def test_forecast_is_omitted_without_sufficient_history() -> None:
    result = analyze_insights(
        b"date,value\n2025-01-01,10\n2025-02-01,20\n",
        InsightsRequest(date_column="date", metric_columns=["value"]),
    )
    assert result["forecasts"] == []
    assert result["insights"][0]["evidence"]["percentage_change"] == 100.0
