const jwt=require('jsonwebtoken');

const env=require('../../config/env');

const generateAccessToken=(payload)=>{

 return jwt.sign(
    payload,
    env.accessTokenSecret,
    {
      expiresIn:
      env.accessTokenExpiresIn
    }
 );

};

const generateRefreshToken=(payload)=>{

 return jwt.sign(
    payload,
    env.refreshTokenSecret,
    {
      expiresIn:
      env.refreshTokenExpiresIn
    }
 );

};

const generateMfaToken=(payload)=>{

 return jwt.sign(
    payload,
    env.accessTokenSecret,
    {
      expiresIn: '5m'
    }
 );

};

module.exports={
 generateAccessToken,
 generateRefreshToken,
 generateMfaToken
};