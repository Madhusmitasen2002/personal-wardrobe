const validate=(schema)=>{

 return(req,res,next)=>{

   const result=schema.safeParse(
      req.body
   );

   if(!result.success){

      const issues = result.error.issues || result.error.errors || [];
      return res.status(400)
      .json({
         success:false,
         message: issues[0]?.message || 'Validation failed',
         errors: issues
      });

   }

   req.body=result.data;

   next();

 };

};

module.exports=validate;