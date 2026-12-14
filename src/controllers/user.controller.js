// import { log } from 'console'
import { ApiError } from "../utils/Apierrors.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { User } from "../models/user.model.js";
import { uploadOnCloudinary } from "../utils/cloudinary.js";
import { apiResponse } from "../utils/Apiresponse.js";
import jwt from "jsonwebtoken";
import mongoose, { mongo } from "mongoose";

const generateAccessAndRefreshTokens = async (userId) => {
  try {
    const user = await User.findById(userId);
    // console.log(
    //   "user insdie generateAccessAndRefreshToken => getting from DB",
    //   user
    // ); ////////////////

    const accessToken = user.generateAccessToken();
    console.log("accessToken from schema=> ", accessToken); ///////////

    const refreshToken = user.generateRefreshToken();
    console.log("refresh Token from schema =>", refreshToken); ////////////

    user.refreshToken = refreshToken;
    await user.save({ validateBeforeSave: false }); // saving refrsh token in DB

    return { accessToken, refreshToken };
  } catch (error) {
    throw new ApiError(
      500,
      "something went wrong while generating access and refresh token"
    );
  }
};

const registerUser = asyncHandler(async (req, res) => {
  const { userName, fullName, email, password } = req.body;

  console.log(req.body); ////////////////////////////////////////
  // console.log(userName);
  // console.log(fullName);
  // console.log(email);
  // console.log(password);

  // checking we have got all the things or not
  if (
    [userName, fullName, email, password].some((field) => field?.trim() == "")
  ) {
    throw new ApiError(400, "All fields are required");
  }

  // finding wheather the user already exist or not.
  const existedUser = await User.findOne({
    $or: [{ userName }, { email }],
  });

  console.log("existedUser from DataBase", existedUser); ///////////////////// at first it will be null and again same thing is called it gets printed

  if (existedUser) {
    throw new ApiError(409, "user with this username and email already exists");
  }

  // req.body => it has all the things that are passed but as we are using multer multer provided us the feature of .files
  // and multer gives us the local file path.. like the code below.
  // console.log("files =>",req.files);

  const avatarLocalPath = req.files?.avatar[0]?.path;
  console.log("avatar path getting from req.files multer", avatarLocalPath); ///////////////

  const coverImagePath = req.files?.coverImage[0]?.path;
  console.log("coverImage Path getting from req.files multer", coverImagePath); ///////////////

  // const avatarLocalPath = await req.files && req.files.avatar && req.files.avatar[0]? req.files.avatar[0].path : null ;
  // const coverImagePath = await req.files && req.files.coverImage && req.files.coverImage[0] ? req.files.coverImage[0].path :null;

  if (!avatarLocalPath) {
    throw new ApiError(400, "Avatar Image Is Required");
  }
  // uploading Avatar and coverImage  in cloudinary
  const avatar = await uploadOnCloudinary(avatarLocalPath);
  console.log("Avatar response after uploading on cloudinary:", avatar); /////////////////////////////

  const coverImage = await uploadOnCloudinary(coverImagePath);
  console.log("coverImage response after uploading on cloudinary:", coverImage); /////////////////////////////

  if (!avatar)
    throw new ApiError(
      400,
      "Avatar Image Is not uploading in cloudinary and it is a compulsray field"
    );

  const userDB = await User.create({
    fullName,
    userName: userName.toLowerCase(),
    email,
    password,
    avatar: avatar.url,
    coverImage: coverImage?.url || "",
  });
  // waiting
  const userCreated_ = await User.findById(userDB._id).select(
    // it is a DB query where we get data from DB
    "-password -refreshToken"
  );

  console.log(
    "getting data from database but expect password and refreshtoken",
    userCreated_
  ); ///////////////

  if (!userCreated_)
    throw new ApiError(500, "something went wrong while registering the user");

  return res
    .status(201)
    .json(new apiResponse(200, userCreated_, "user registered successfully"));
});

const loginUser = asyncHandler(async (req, res) => {
  const { userName, email, password } = req.body;
  if (!(userName || email)) {
    throw new ApiError(400, "userName or email is required");
  }

  const user = await User.findOne({
    //gets the data form DataBase
    $or: [{ userName }, { email }],
  });

  console.log("user from database inside login =>", user); ///////////////

  if (!user) {
    throw new ApiError(404, "user doesnot exist");
  }

  const isPasswordCorrect = await user.isPasswordCorrect(password); // bcrypt

  if (!isPasswordCorrect) {
    throw new ApiError(401, "Entered password is incorrect");
  }

  const { accessToken, refreshToken } = await generateAccessAndRefreshTokens(
    user._id
  );
  //   console.log(accessToken);
  //   console.log(refreshToken);

  const loggedInUser = await User.findById(user._id).select(
    "-password -refreshToken"
  ); // from DB

  console.log("getting data from DB inside login", loggedInUser); /////////////////////

  const options = {
    httpOnly: true,
    secure: true, // after we do this we cannot modify from front end we can only modify from server
    sameSite: "none",
  };
  return res
    .status(200)
    .cookie("accessToken", accessToken, options)
    .cookie("refreshToken", refreshToken, options)
    .json(
      new apiResponse(
        200,
        {
          user: loggedInUser,
          accessToken,
          refreshToken,
        },
        "user Logged In SuccessFully"
      )
    );
});

const logOutUser = asyncHandler(async (req, res) => {
  //deleting token
  User.findByIdAndUpdate(req.user._id, {
    $set: {
      refreshToken: undefined,
    },
  });

  const options = {
    httpOnly: true,
    secure: true, // after we do this we cannot modify from front end we can only modify from server
    sameSite: "none",
  };
  return res
    .status(200)
    .clearCookie("accessToken", options)
    .clearCookie("refreshToken", options)
    .json(new apiResponse(200, {}, "User Logged Out "));
});

const refreshAccessToken = asyncHandler(async (req, res) => {
  const incomingRefreshToken =
    req.cookies?.refreshToken || req.body.refreshToken;
  // console.log("controller check refreshToken");

  if (!incomingRefreshToken) {
    throw new ApiError(401, "unauthorized request token not available");
  }
  const decodedRefreshToken = jwt.verify(
    incomingRefreshToken,
    process.env.REFRESH_TOKEN_SECRET
  );

  const user = await User.findById(decodedRefreshToken._id);

  if (!user) {
    throw new ApiError(401, "invalid refresh token");
  }

  if (incomingRefreshToken !== user?.refreshToken) {
    throw new ApiError(
      401,
      "Refresh Token is Expired or not valid refreshToken "
    );
  }

  const options = {
    httpOnly: true,
    secure: true,
    sameSite: "none",
  };

  const { accessToken, refreshToken } = await generateAccessAndRefreshTokens(
    user._id
  );
  return res
    .status(200)
    .cookie("accessToken", accessToken, options)
    .cookie("refreshToken", refreshToken, options)
    .json(
      new apiResponse(
        200,
        { refreshToken, accessToken },
        "accessToken refreshed"
      )
    );
});

const changeCurrentPassword = asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = req.body; // sent from postman or front-end

  const user = await User.findById(req.user?._id); //correction
  const isPasswordCorrect = user.isPasswordCorrect(oldPassword);

  if (!isPasswordCorrect) {
    throw new ApiError(400, "password Incorrect");
  }

  user.password = newPassword; // how does it works ???
  await user.save({ validateBeforeSave: false });

  return res
    .status(200)
    .json(
      new apiResponse(200, isPasswordCorrect, "password changed successfully")
    );
});

const getCurrUser = asyncHandler(async (req, res) => {
  return res
    .status(200)
    .json(new apiResponse(200, {}, "current user got successfully"));
});

const updateAccountDetails = asyncHandler(async (req, res) => {
  console.log("body", req.body);
  console.log("USER", req.user);

  const { userName, fullName } = req.body;
  if (!(userName && fullName)) {
    return new ApiError(400, "these field are required");
  }
  console.log("userName =", userName);
  console.log("fullName =", fullName);

  const user = await User.findByIdAndUpdate(
    req.user?._id,
    {
      $set: {
        fullName,
        userName,
      },
    },
    { new: true }
  ).select("-password");

  return res
    .status(200)
    .json(
      new apiResponse(200, { user }, "account details updated successfully")
    );
});
const updataUserAvatar = asyncHandler(async (req, res) => {
  const avatarLocalPath = req.file?.path;
  if (!avatarLocalPath) {
    throw new ApiError(400, "avatar local file not found or it doesnot exist");
  }

  const avatar = await uploadOnCloudinary(avatarLocalPath);

  if (!avatar.url) {
    throw new ApiError(400, "error while uploading in cloudinary");
  }

  const user = await User.findByIdAndUpdate(
    req.user._id,
    {
      set: {
        avatar: avatar.url,
      },
    },
    { new: true }
  );

  return res
    .status(200)
    .json(new apiResponse(200, user, "avatar updated successfully"));
});
const updataUserCoverImage = asyncHandler(async (req, res) => {
  const coverImageLocalPath = req.file?.path;
  if (!coverImageLocalPath) {
    throw new ApiError(
      400,
      "coverImageLocalPath local file not found or it doesnot exist"
    );
  }

  const coverImage = await uploadOnCloudinary(coverImageLocalPath);

  if (!coverImage.url) {
    throw new ApiError(400, "error while uploading in cloudinary");
  }

  const user = await User.findByIdAndUpdate(
    req.user._id,
    {
      set: {
        coverImage: coverImage.url,
      },
    },
    { new: true }
  );

  return res
    .status(200)
    .json(new apiResponse(200, user, "CoverImage updated successfully"));
});

const getUserChannelProfile = asyncHandler(async (req, res) => {
  const { userName } = req.params;
  if (!userName?.trim()) {
    throw new ApiError(400, "UserName not found");
  }

  const channel = await User.aggregate([
    {
      $match: {
        userName: userName.toLowerCase(),
      },
    },
    {
      $lookup: {
        from: "subscriptions", // goes to subscription DB / DB model
        localField: "_id",
        foreignField: "channelId",
        as: "subscribers", // creates an array with this name
      },
    },
    {
      $lookup: {
        from: "subscriptions",
        localField: "_id",
        foreignField: "subscriber",
        as: "subscribedTo",
      },
    },
    {
      $addFields: {
        subscriberscount: {
          $size: "$subscribers",
        },
        subscribedToCount: {
          $size: "$subscribedTo",
        },
        isSubscribed: {
          $cond: {
            if: { $in: [req.user?._id, "$subscribers.subscriber"] },
            then: true,
            else: false,
          },
        },
      },
    },
  ]);
  console.log(channel); //

  if (!channel?.length) {
    throw new ApiError(400, "channel doesnot exists");
  }

  return res
    .status(200)
    .json(new apiResponse(200, { channel }, "User Channel Fetched"));
});

const getWatchHistory = asyncHandler(async (req, res) => {
  const user = await User.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(req.user._id),
      },
    },
    {
      $lookup: {
        from: "videos",
        localField: "watchHistory",
        foreignField: "_id",
        as: "watchHistory",
        pipeline: [
          {
            $lookup: {
              from: "users",
              localField: "owner",
              foreignField: "_id",
              as: "Owner",
              pipeline: [
                {
                  $project: {
                    fullName: 1,
                    userName: 1,
                    avatar: 1,
                  },
                },
              ],
            },
          },
          {
            $addFields: {
              owner: {
                $first: "$Owner",
              },
            },
          },
        ],
      },
    },
  ]);
  if (!user) {
    throw new ApiError(400, "video not found");
  }

  console.log("working upto here sugam gyawali");
  console.log(user);

  return res.status(200).json(
    new apiResponse(
      200,
      user[0].watchHistory,
      // user,
      "successfullt got watchHistory"
    )
  );
});

const removevideoFromWatchHistory = asyncHandler(async (req, res) => {
  const { ownerId } = req.params;
  const { videoId } = req.body;
  if (!ownerId) {
    throw new ApiError(
      400,
      "video cannot be removed due to some technical reasons"
    );
  }
  const removeVideo = await User.findByIdAndUpdate(
    {
      _id: ownerId,
    },
    {
      $pull: { watchHistory: new mongoose.Types.ObjectId(videoId) },
    }
  );
  return res
    .status(200)
    .json(new apiResponse(200, { removeVideo }, "videoremoved successfully"));
});

const getUserVideos = asyncHandler(async (req, res) => {
  const user = await User.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(req.user._id),
      },
    },
    {
      $lookup: {
        from: "videos",
        localField: "_id",
        foreignField: "owner",
        as: "userVideos",
        pipeline: [
          {
            $lookup: {
              from: "users",
              localField: "owner",
              foreignField: "_id",
              as: "owner",
              pipeline: [
                {
                  $project: {
                    password: 0,
                    refreshToken: 0,
                  },
                },
              ],
            },
          },
          {
            $unwind: "$owner",
          },
        ],
      },
    },
    {
      $project: {
        password: 0,
        refreshToken: 0,
      },
    },
    {
      $addFields: {
        videoscount: {
          $size: "$userVideos",
        },
      },
    },
  ]);
  if (!user?.length) {
    throw new ApiError(400, "video not found");
  }
  console.log("myvideos", user);

  return res
    .status(200)
    .json(new apiResponse(200, { user }, "videos got successfully"));
});

const getChannel = asyncHandler(async (req, res) => {
  const { userName } = req.params;
  // console.log("get channelllllllllll", req.user._id);

  const matchCondition = userName
    ? { userName: userName }
    : { _id: new mongoose.Types.ObjectId(req.user._id) };
  // console.log("loggedIn user", req.user);
  if (!matchCondition) {
    throw new ApiError(401, "something went wrong broo, fuck ");
  }

  if (userName || req.user._id) {
    const channel = await User.aggregate([
      {
        $match: matchCondition,
      },
      {
        $lookup: {
          from: "videos",
          localField: "_id",
          foreignField: "owner",
          as: "Videos",
        },
      },
      {
        $project: {
          password: 0,
          refreshToken: 0,
          watchHistory: 0,
        },
      },
    ]);
    if (!channel) {
      throw new ApiError(401, "something went wrong");
    }
    // console.log(channel);

    return res
      .status(200)
      .json(new apiResponse(200, { channel }, "got channel successfully"));
  } else {
    throw new ApiError(
      404,
      "user not found which means user has not logged In"
    );
  }
});

export {
  registerUser,
  loginUser,
  logOutUser,
  refreshAccessToken,
  changeCurrentPassword,
  getCurrUser,
  updateAccountDetails,
  updataUserAvatar,
  updataUserCoverImage,
  getUserChannelProfile,
  getWatchHistory,
  getUserVideos,
  getChannel,
  removevideoFromWatchHistory,
};

//get user details from frontend
