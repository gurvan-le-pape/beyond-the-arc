"""The better team wins more often, and not always, on whole pools. The marks were chosen before
they were measured: without the effect of the levels, or with half of it, they are missed."""

from tests.made_up_pools import pools

POOLS = 40


def test_the_stronger_team_wins_its_matches_and_its_pool_often_enough_and_not_too_often():
    played = pools(POOLS)
    won = sum(pool.won_by_the_stronger for pool in played) / sum(pool.matches for pool in played)
    places = [pool.place_of_the_strongest for pool in played]

    assert 0.58 <= won <= 0.63
    assert places.count(1) >= 8
    assert sum(place > 6 for place in places) <= 10
