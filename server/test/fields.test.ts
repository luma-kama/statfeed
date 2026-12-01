import { describe, expect, it } from 'vitest';
import { F } from '../src/fields.js';

describe('fields', () => {
  it("extracts the event's name and data", () => {
    const msg = { event: 'GoalScored', data: { GoalSpeed: 142 } };
    expect(F.eventName(msg)).toBe('GoalScored');
    expect(F.eventData(msg)).toEqual({ GoalSpeed: 142 });
  });

  it('accepts capitalization variants', () => {
    expect(F.eventName({ Event: 'MatchEnded', Data: {} })).toBe('MatchEnded');
  });

  it('extracts players and their fields', () => {
    const d = {
      Players: [
        { PrimaryId: 'steam:1', Name: 'Diego', TeamNum: 0, Score: 412, Goals: 1, Assists: 2, Saves: 3, Shots: 4, Boost: 64 },
      ],
    };
    const p = F.players(d)[0];
    expect(F.playerId(p)).toBe('steam:1');
    expect(F.playerName(p)).toBe('Diego');
    expect(F.playerTeam(p)).toBe(0);
    expect(F.playerStat(p, 'goals')).toBe(1);
    expect(F.playerStat(p, 'boost')).toBe(64);
  });

  it('extracts the team score (Teams[] format)', () => {
    expect(F.teamScores({ Teams: [{ Score: 2 }, { Score: 3 }] })).toEqual([2, 3]);
  });

  it('extracts the clock and guid', () => {
    expect(F.gameTime({ Game: { TimeSeconds: 107 } })).toBe(107);
    expect(F.matchGuid({ MatchGuid: 'G-1' })).toBe('G-1');
  });

  it('returns safe defaults on an empty payload', () => {
    expect(F.players({})).toEqual([]);
    expect(F.teamScores({})).toEqual([0, 0]);
    expect(F.gameTime({})).toBeUndefined();
    expect(F.playlist({})).toBeUndefined();
    expect(F.mapName({ Map: 'DFH Stadium' })).toBe('DFH Stadium');
    expect(F.playerId({ PrimaryId: null })).toBeUndefined();
  });

  it('extracts BallSpeed from CrossbarHit (a flat field, not Game.Ball.Speed)', () => {
    expect(F.crossbarSpeed({ BallSpeed: 43.6, Game: { Ball: { Speed: 3200 } } })).toBe(43.6);
    expect(F.crossbarSpeed({})).toBeUndefined();
  });

  it('decodes a real payload: Data as a double-encoded JSON string, Teams inside Game (ids replaced)', () => {
    const raw = {
      Event: 'UpdateState',
      Data: '{"MatchGuid":"00000000000000000000000000000004","Players":[{"Name":"diegoplays","PrimaryId":"Steam|10000000000000000|0","Shortcut":1,"TeamNum":0,"Score":120,"Goals":1,"Shots":2,"Assists":0,"Saves":1,"Touches":9,"CarTouches":3,"Demos":1,"bHasCar":true,"Boost":47}],"Game":{"Teams":[{"Name":"Blue","TeamNum":0,"Score":2},{"Name":"Orange","TeamNum":1,"Score":3}],"TimeSeconds":142,"bOvertime":true,"Arena":"EuroStadium_Night_P"}}',
    };
    expect(F.eventName(raw)).toBe('UpdateState');
    const d = F.eventData(raw);
    expect(F.matchGuid(d)).toBe('00000000000000000000000000000004');
    expect(F.teamScores(d)).toEqual([2, 3]);
    expect(F.gameTime(d)).toBe(142);
    expect(F.isOvertime(d)).toBe(true);
    expect(F.mapName(d)).toBe('EuroStadium_Night_P');
    const p = F.players(d)[0];
    expect(F.playerId(p)).toBe('Steam|10000000000000000|0');
    expect(F.playerStat(p, 'demos')).toBe(1);
    expect(F.playerStat(p, 'boost')).toBe(47);
  });

  it('extracts broadcast telemetry: touches, carTouches, flags and attacker', () => {
    const p = {
      Name: 'Cinder',
      TeamNum: 0,
      Touches: 9,
      CarTouches: 3,
      bBoosting: true,
      bDemolished: true,
      Attacker: { Name: 'Onyx', Shortcut: 6, TeamNum: 1 },
    };
    expect(F.playerStat(p, 'touches')).toBe(9);
    expect(F.playerStat(p, 'carTouches')).toBe(3);
    expect(F.bBoosting(p)).toBe(true);
    expect(F.bDemolished(p)).toBe(true);
    expect(F.playerName(F.attacker(p))).toBe('Onyx');
  });

  it('missing flags are false; a missing attacker is undefined (optional)', () => {
    const p = { Name: 'ninguém', TeamNum: 1, bDemolished: true }; // a demo with no Attacker
    expect(F.bBoosting(p)).toBe(false);
    expect(F.bDemolished(p)).toBe(true);
    expect(F.attacker(p)).toBeUndefined();
    expect(F.attacker({})).toBeUndefined();
  });

  it("extracts the ball's speed/team and team colors from inside Game", () => {
    const d = {
      Game: {
        Teams: [
          { Name: 'Blue', TeamNum: 0, Score: 0, ColorPrimary: '1873FF', ColorSecondary: 'FFFFFF' },
          { Name: 'Orange', TeamNum: 1, Score: 0, ColorPrimary: 'C26418', ColorSecondary: '000000' },
        ],
        Ball: { Speed: 78.9, TeamNum: 1 },
      },
    };
    expect(F.ballSpeed(d)).toBeCloseTo(78.9);
    expect(F.ballTeam(d)).toBe(1);
    expect(F.teamColors(d)).toEqual([
      { num: 0, name: 'Blue', colorPrimary: '1873FF', colorSecondary: 'FFFFFF' },
      { num: 1, name: 'Orange', colorPrimary: 'C26418', colorSecondary: '000000' },
    ]);
  });

  it("an untouched ball (TeamNum 255) and a payload with no ball/teams don't break", () => {
    expect(F.ballTeam({ Game: { Ball: { Speed: 0, TeamNum: 255 } } })).toBe(255);
    expect(F.ballSpeed({})).toBeUndefined();
    expect(F.ballTeam({})).toBeUndefined();
    expect(F.teamColors({})).toEqual([]);
  });

  it("an empty guid counts as absent; MainTarget is the statfeed's author", () => {
    expect(F.matchGuid({ MatchGuid: '' })).toBeUndefined();
    const sf = F.eventData({
      Event: 'StatfeedEvent',
      Data: '{"MatchGuid":"G","EventName":"Demolish","Type":"Demolition","MainTarget":{"Name":"Cinder","Shortcut":2,"TeamNum":0}}',
    });
    expect(F.statfeedType(sf)).toBe('Demolish');
    expect(F.playerName(F.statfeedPlayer(sf))).toBe('Cinder');
  });

  it("ballLocationX and ballHitPlayer extract the BallHit's touch", () => {
    const d = { Players: [{ Name: 'Diego', TeamNum: 0 }], Ball: { Location: { X: 12.5, Y: -83.4, Z: 55 } } };
    expect(F.ballLocationX(d)).toBe(12.5);
    expect(F.ballLocationY(d)).toBe(-83.4);
    const p = F.ballHitPlayer(d);
    expect(F.playerName(p)).toBe('Diego');
    expect(F.playerTeam(p)).toBe(0);
  });

  it("goalLastTouch returns BallLastTouch's Player (an object with Name/TeamNum)", () => {
    const data = {
      Scorer: { Name: 'A', TeamNum: 0 },
      BallLastTouch: { Player: { Name: 'B', TeamNum: 1 }, Speed: 79.4 },
    };
    const p = F.goalLastTouch(data);
    expect(F.playerName(p)).toBe('B');
    expect(F.playerTeam(p)).toBe(1);
  });
});
